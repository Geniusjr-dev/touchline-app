-- Additive migration. No changes to competitions, teams, matches or scoring.
begin;
create table if not exists public.touchline_usage_daily (
  visit_day date not null,
  visitor_hash text not null check (visitor_hash ~ '^[0-9a-f]{64}$'),
  page_path text not null check (length(page_path) <= 100),
  device text not null check (device in ('mobile','tablet','desktop')),
  page_views integer not null default 0 check (page_views between 0 and 1000),
  last_seen timestamptz not null default now(),
  primary key (visit_day, visitor_hash, page_path)
);
create index if not exists touchline_usage_recent_idx on public.touchline_usage_daily(last_seen desc);
create table if not exists public.touchline_usage_config (
  singleton boolean primary key default true check (singleton),
  started_at timestamptz not null default now(),
  last_cleanup date
);
insert into public.touchline_usage_config(singleton) values (true) on conflict do nothing;
alter table public.touchline_usage_daily enable row level security;
alter table public.touchline_usage_config enable row level security;
revoke all on public.touchline_usage_daily, public.touchline_usage_config from public, anon, authenticated;

-- Public visitors submit only via the same-origin server endpoint. The secret
-- service key is never sent to the browser. This RPC is not executable by visitors.
create or replace function public.record_touchline_visit(p_visitor text, p_path text, p_device text, p_view boolean)
returns void language plpgsql security definer set search_path = '' as $$
declare
  v_day date := (now() at time zone 'UTC')::date;
  v_kind text;
  v_entity uuid;
begin
  if p_visitor is null or p_visitor !~ '^[0-9a-f]{64}$' or p_device is null or p_device not in ('mobile','tablet','desktop') or p_view is null or p_path is null then
    raise exception 'Invalid analytics visit';
  end if;
  if p_path not in ('/','/news','/leagues','/following','/search') then
    if p_path !~ '^/(match|league|team|player|news)/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$' then
      raise exception 'Invalid analytics path';
    end if;
    v_kind := split_part(p_path, '/', 2);
    v_entity := split_part(p_path, '/', 3)::uuid;
    if (v_kind = 'match' and not exists (select 1 from public.matches where id = v_entity))
       or (v_kind = 'league' and not exists (select 1 from public.competitions where id = v_entity))
       or (v_kind = 'team' and not exists (select 1 from public.teams where id = v_entity))
       or (v_kind = 'player' and not exists (select 1 from public.players where id = v_entity))
       or (v_kind = 'news' and not exists (select 1 from public.news_posts where id = v_entity and published_at <= now())) then
      return;
    end if;
  end if;
  -- Retain the current UTC day and 89 preceding days; one cleanup per day.
  update public.touchline_usage_config set last_cleanup = v_day
    where singleton and (last_cleanup is null or last_cleanup < v_day);
  if found then
    delete from public.touchline_usage_daily where visit_day < v_day - 89;
  end if;
  insert into public.touchline_usage_daily as usage (visit_day, visitor_hash, page_path, device, page_views, last_seen)
  values (v_day, p_visitor, p_path, p_device, case when p_view then 1 else 0 end, now())
  on conflict (visit_day, visitor_hash, page_path) do update set
    page_views = least(1000, usage.page_views + excluded.page_views),
    device = excluded.device,
    last_seen = greatest(usage.last_seen, excluded.last_seen);
end;
$$;
revoke all on function public.record_touchline_visit(text,text,text,boolean) from public, anon, authenticated;
grant execute on function public.record_touchline_visit(text,text,text,boolean) to service_role;

-- App-wide reports belong to active administrators of the original Touchline
-- organization, not every organization or scorer. The slug is the one created
-- by 001_match_integrity.sql; inspect it if the portal denies your account.
create or replace function public.can_read_touchline_analytics()
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.organizations org
    join public.organization_members membership on membership.organization_id = org.id
    join public.profiles profile on profile.id = membership.user_id
    where org.slug = 'touchline' and membership.user_id = auth.uid()
      and membership.active and membership.role = 'admin' and profile.status = 'active'
  );
$$;
revoke all on function public.can_read_touchline_analytics() from public, anon, authenticated;
grant execute on function public.can_read_touchline_analytics() to authenticated;

create or replace function public.touchline_analytics_report(p_days integer default 7)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_today date := (now() at time zone 'UTC')::date;
  v_start date;
  v_result jsonb;
begin
  if not public.can_read_touchline_analytics() then
    raise exception 'Touchline analytics access denied' using errcode = '42501';
  end if;
  if p_days is null or p_days not in (1,7,30,90) then raise exception 'Invalid reporting period'; end if;
  v_start := v_today - (p_days - 1);
  with period as (
    select * from public.touchline_usage_daily where visit_day between v_start and v_today
  ), visitors as (
    select visitor_hash, count(distinct visit_day) as days from period group by visitor_hash
  ), devices as (
    select distinct on (visitor_hash) visitor_hash, device from period
      order by visitor_hash, last_seen desc, page_path
  ), daily as (
    select visit_day, count(distinct visitor_hash) as visitors, sum(page_views) as views from period group by visit_day
  ), days as (
    select (v_start + n)::date as day from generate_series(0, p_days - 1) n
  ), match_views as (
    select case when page_path like '/match/%' then split_part(page_path,'/',3)::uuid end as match_id, visitor_hash, page_views
    from period where page_path like '/match/%'
  ), competition_views as (
    select case when page_path like '/league/%' then split_part(page_path,'/',3)::uuid end as competition_id, visitor_hash, page_views
      from period where page_path like '/league/%'
    union all
    select match.competition_id, mv.visitor_hash, mv.page_views
      from match_views mv join public.matches match on match.id = mv.match_id where match.competition_id is not null
  ), competition_rank as (
    select comp.id, comp.name, count(distinct cv.visitor_hash) as visitors, sum(cv.page_views) as views
    from competition_views cv join public.competitions comp on comp.id = cv.competition_id
    group by comp.id, comp.name order by visitors desc, views desc, comp.name limit 10
  ), match_rank as (
    select fixture.id, coalesce(home.name,'TBD') || ' vs ' || coalesce(away.name,'TBD') as name,
      count(distinct mv.visitor_hash) as visitors, sum(mv.page_views) as views
    from match_views mv join public.matches fixture on fixture.id = mv.match_id
    left join public.teams home on home.id = fixture.home_id left join public.teams away on away.id = fixture.away_id
    group by fixture.id, home.name, away.name order by visitors desc, views desc, name limit 10
  ), active as (
    select visitor_hash, page_path from public.touchline_usage_daily where last_seen >= now() - interval '5 minutes'
  ), device_counts as (
    select device, count(*) as visitors from devices group by device
  ), active_match_rank as (
    select fixture.id, coalesce(home.name,'TBD') || ' vs ' || coalesce(away.name,'TBD') as name, count(distinct a.visitor_hash) as visitors
      from active a join public.matches fixture on fixture.id = case when a.page_path like '/match/%' then split_part(a.page_path,'/',3)::uuid end
      left join public.teams home on home.id = fixture.home_id left join public.teams away on away.id = fixture.away_id
      group by fixture.id, home.name, away.name order by visitors desc, name limit 10
  )
  select jsonb_build_object(
    'from', v_start, 'to', v_today, 'generated_at', now(),
    'started_at', (select started_at from public.touchline_usage_config where singleton),
    'unique_visitors', (select count(*) from visitors),
    'page_views', (select coalesce(sum(page_views),0) from period),
    'returning_visitors', (select count(*) from visitors where days > 1),
    'active_visitors', (select count(distinct visitor_hash) from active),
    'daily', (select coalesce(jsonb_agg(jsonb_build_object('day',days.day,'visitors',coalesce(daily.visitors,0),'views',coalesce(daily.views,0)) order by days.day),'[]'::jsonb) from days left join daily on daily.visit_day = days.day),
    'devices', (select coalesce(jsonb_agg(to_jsonb(dc) order by dc.visitors desc),'[]'::jsonb) from device_counts dc),
    'competitions', (select coalesce(jsonb_agg(to_jsonb(cr) order by cr.visitors desc, cr.views desc),'[]'::jsonb) from competition_rank cr),
    'matches', (select coalesce(jsonb_agg(to_jsonb(mr) order by mr.visitors desc, mr.views desc),'[]'::jsonb) from match_rank mr),
    'active_matches', (select coalesce(jsonb_agg(to_jsonb(am) order by am.visitors desc),'[]'::jsonb) from active_match_rank am)
  ) into v_result;
  return v_result;
end;
$$;
revoke all on function public.touchline_analytics_report(integer) from public, anon, authenticated;
grant execute on function public.touchline_analytics_report(integer) to authenticated;
commit;
