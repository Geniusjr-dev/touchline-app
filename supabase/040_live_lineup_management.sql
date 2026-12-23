-- 040: Per-match shirt numbers and live tactical changes.
-- Opening lineups remain the historical record; substitutions remain match events.
begin;

alter table public.match_lineups add column if not exists shirt_number integer
  check (shirt_number between 1 and 99);
-- Preserve the numbers currently shown on existing published lineups.
update public.match_lineups ml set shirt_number=p.number
from public.players p where p.id=ml.player_id and ml.shirt_number is null and p.number between 1 and 99;

alter table public.events add column if not exists substitution_out_player_id uuid
  references public.players(id) on delete set null;

create table if not exists public.match_tactical_swaps (
  id uuid primary key default gen_random_uuid(),
  match_id uuid not null references public.matches(id) on delete cascade,
  team_id uuid not null references public.teams(id) on delete cascade,
  first_player_id uuid not null references public.players(id) on delete cascade,
  second_player_id uuid not null references public.players(id) on delete cascade,
  period integer not null,
  elapsed_seconds integer not null,
  created_at timestamptz not null default clock_timestamp(),
  check (first_player_id <> second_player_id)
);
create index if not exists match_tactical_swaps_match_idx on public.match_tactical_swaps(match_id,team_id,created_at);
alter table public.match_tactical_swaps enable row level security;
revoke all on public.match_tactical_swaps from public, anon, authenticated;
grant select on public.match_tactical_swaps to authenticated;
drop policy if exists "scorers read tactical swaps" on public.match_tactical_swaps;
create policy "scorers read tactical swaps" on public.match_tactical_swaps for select to authenticated
  using (public.can_score_match(match_id));

create or replace function public.save_numbered_match_lineup(
  p_match_id uuid,
  p_team_id uuid,
  p_formation text,
  p_starters uuid[],
  p_starter_slots integer[],
  p_substitutes uuid[],
  p_shirt_numbers integer[]
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match public.matches%rowtype;
  v_starters uuid[] := coalesce(p_starters, array[]::uuid[]);
  v_starter_slots integer[] := coalesce(p_starter_slots, array[]::integer[]);
  v_substitutes uuid[] := coalesce(p_substitutes, array[]::uuid[]);
  v_all_players uuid[];
  v_registered_count integer;
  v_formation text := nullif(btrim(coalesce(p_formation, '')), '');
  v_numbers integer[] := coalesce(p_shirt_numbers, array[]::integer[]);
begin
  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'This match was not found';
  end if;

  if not coalesce(public.can_score_match(p_match_id), false) and not (
    coalesce(public.is_team_representative(p_team_id), false)
    and v_match.status = 'scheduled'
    and v_match.operation_mode = 'live'
    and v_match.locked_at is null
    and exists (
      select 1 from public.teams t
      where t.id = p_team_id and t.organization_id = v_match.organization_id
    )
  ) then
    raise exception 'You are not authorised to manage this match lineup';
  end if;

  if p_team_id is distinct from v_match.home_id and p_team_id is distinct from v_match.away_id then
    raise exception 'The selected team is not playing in this match';
  end if;

  -- Once the opening XI has been published, live changes are recorded separately.
  if v_match.status <> 'scheduled' and (
    (v_match.status not in ('live','ht','et_live','et_ht') and not (v_match.status='ft' and v_match.operation_mode='retrospective'))
    or exists (select 1 from public.match_lineups where match_id=p_match_id and team_id=p_team_id)
  ) then
    raise exception 'The starting lineup is already published. Use live lineup changes instead';
  end if;
  if v_match.locked_at is not null then raise exception 'The match is locked'; end if;

  if cardinality(v_starters) <> cardinality(v_starter_slots) then
    raise exception 'Every starter must have one formation position';
  end if;

  if cardinality(v_starters) <> 11 then
    raise exception 'A published lineup must contain exactly 11 starters';
  end if;

  if v_formation is null then
    raise exception 'Select a formation before publishing the lineup';
  end if;

  if char_length(v_formation) > 30 then
    raise exception 'The formation is too long';
  end if;

  if exists (
    select 1
    from unnest(v_starter_slots) as selected(slot_index)
    where selected.slot_index is null or selected.slot_index not between 0 and 10
  ) then
    raise exception 'A lineup position is invalid';
  end if;

  if exists (
    select 1
    from unnest(v_starter_slots) as selected(slot_index)
    group by selected.slot_index
    having count(*) > 1
  ) then
    raise exception 'A formation position can contain only one player';
  end if;

  if not (0 = any(v_starter_slots)) then
    raise exception 'Select a goalkeeper before publishing the lineup';
  end if;

  v_all_players := v_starters || v_substitutes;
  if cardinality(v_numbers) <> cardinality(v_all_players)
     or exists (select 1 from unnest(v_numbers) n where n is null or n not between 1 and 99)
     or (select count(distinct n) from unnest(v_numbers) n) <> cardinality(v_numbers) then
    raise exception 'Assign a different shirt number from 1 to 99 to every match player';
  end if;

  if exists (
    select 1
    from unnest(v_all_players) as selected(player_id)
    group by selected.player_id
    having count(*) > 1
  ) then
    raise exception 'A player cannot be selected more than once';
  end if;

  select count(*) into v_registered_count
  from public.players
  where team_id = p_team_id
    and id = any(v_all_players);

  if v_registered_count <> cardinality(v_all_players) then
    raise exception 'Every selected player must belong to this team squad';
  end if;

  delete from public.match_lineups
  where match_id = p_match_id and team_id = p_team_id;

  insert into public.match_lineups (
    match_id,
    team_id,
    player_id,
    role,
    formation,
    sort_order,
    slot_index,
    shirt_number
  )
  select
    p_match_id,
    p_team_id,
    selected.player_id,
    'starter',
    v_formation,
    selected.ordinality::integer,
    selected.slot_index,
    v_numbers[selected.ordinality::integer]
  from unnest(v_starters, v_starter_slots) with ordinality
    as selected(player_id, slot_index, ordinality);

  insert into public.match_lineups (
    match_id,
    team_id,
    player_id,
    role,
    formation,
    sort_order,
    slot_index,
    shirt_number
  )
  select
    p_match_id,
    p_team_id,
    selected.player_id,
    'substitute',
    v_formation,
    selected.ordinality::integer,
    null,
    v_numbers[cardinality(v_starters) + selected.ordinality::integer]
  from unnest(v_substitutes) with ordinality
    as selected(player_id, ordinality);
end;
$$;

revoke all on function public.save_numbered_match_lineup(uuid,uuid,text,uuid[],integer[],uuid[],integer[]) from public, anon;
grant execute on function public.save_numbered_match_lineup(uuid,uuid,text,uuid[],integer[],uuid[],integer[]) to authenticated;

-- Team representatives register identity only; legacy squad numbers remain untouched.
create or replace function public.save_team_rep_player(
  p_team_id uuid,p_player_id uuid,p_name text,p_number integer,p_position text
)
returns uuid language plpgsql security definer set search_path=public as $$
declare v_id uuid;
begin
  if not coalesce(public.is_team_representative(p_team_id),false) then
    raise exception 'You can only manage the squad assigned to your account';
  end if;
  if nullif(btrim(p_name),'') is null or char_length(p_name)>120
    or p_position is null or p_position not in ('Goalkeeper','Defender','Midfielder','Forward') then
    raise exception 'Enter a valid player name and position';
  end if;
  if p_player_id is null then
    insert into public.players(team_id,name,position) values(p_team_id,btrim(p_name),p_position) returning id into v_id;
  else
    update public.players set name=btrim(p_name),position=p_position
      where id=p_player_id and team_id=p_team_id returning id into v_id;
    if not found then raise exception 'This player is not in your squad'; end if;
  end if;
  return v_id;
end;
$$;
revoke all on function public.save_team_rep_player(uuid,uuid,text,integer,text) from public, anon;
grant execute on function public.save_team_rep_player(uuid,uuid,text,integer,text) to authenticated;

-- Compute eligible players from the opening sheet and event history.
-- Tactical swaps do not affect eligibility; a dismissed or replaced player cannot re-enter.
create or replace function public.match_lineup_membership(
  p_match_id uuid, p_team_id uuid, p_period integer default null,
  p_elapsed integer default null, p_created_at timestamptz default null, p_event_id uuid default null
)
returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_side text;
  v_on uuid[];
  v_bench uuid[];
  v_event public.events%rowtype;
  v_in uuid;
  v_out uuid;
  v_ids uuid[];
begin
  select case when home_id=p_team_id then 'home' when away_id=p_team_id then 'away' end
    into v_side from public.matches where id=p_match_id;
  if v_side is null then raise exception 'Team is not playing in this match'; end if;

  select coalesce(array_agg(player_id) filter (where role='starter'),array[]::uuid[]),
         coalesce(array_agg(player_id) filter (where role='substitute'),array[]::uuid[])
    into v_on,v_bench from public.match_lineups where match_id=p_match_id and team_id=p_team_id;

  for v_event in select * from public.events e
    where e.match_id=p_match_id and e.side=v_side and e.type in ('sub','red')
      and (p_period is null or
        (coalesce(e.period,1),coalesce(e.elapsed_seconds,e.minute*60,0),e.created_at,e.id)
        <= (p_period,coalesce(p_elapsed,0),coalesce(p_created_at,'infinity'::timestamptz),
            coalesce(p_event_id,'ffffffff-ffff-ffff-ffff-ffffffffffff'::uuid)))
    order by coalesce(e.period,1),coalesce(e.elapsed_seconds,e.minute*60,0),e.created_at,e.id
  loop
    if v_event.type='sub' then
      v_out := v_event.substitution_out_player_id;
      if v_out is null and nullif(btrim(v_event.assist),'') is not null then
        select array_agg(id) into v_ids from public.players
          where id=any(v_on) and lower(btrim(name))=lower(btrim(v_event.assist));
        if cardinality(v_ids)=1 then v_out:=v_ids[1]; end if;
      end if;
      v_in := v_event.player_id;
      if v_in is null and nullif(btrim(v_event.player),'') is not null then
        select array_agg(id) into v_ids from public.players
          where id=any(v_bench) and lower(btrim(name))=lower(btrim(v_event.player));
        if cardinality(v_ids)=1 then v_in:=v_ids[1]; end if;
      end if;
      if v_out=any(v_on) and v_in=any(v_bench) then
        v_on:=array_append(array_remove(v_on,v_out),v_in);
        v_bench:=array_remove(v_bench,v_in);
      end if;
    elsif coalesce(v_event.recipient_type,'player') <> 'team_official' then
      v_out:=v_event.player_id;
      if v_out is null and nullif(btrim(v_event.player),'') is not null then
        select array_agg(id) into v_ids from public.players
          where id=any(v_on||v_bench) and lower(btrim(name))=lower(btrim(v_event.player));
        if cardinality(v_ids)=1 then v_out:=v_ids[1]; end if;
      end if;
      if v_out is not null then
        v_on:=array_remove(v_on,v_out);
        v_bench:=array_remove(v_bench,v_out);
      end if;
    end if;
  end loop;
  return jsonb_build_object('on_field',v_on,'bench',v_bench);
end;
$$;
revoke all on function public.match_lineup_membership(uuid,uuid,integer,integer,timestamptz,uuid) from public, anon, authenticated;

-- Preserve historical goal attribution and resolve new outgoing players by exact ID.
create or replace function public.match_player_was_on_field(
  p_match_id uuid,
  p_team_id uuid,
  p_player_id uuid,
  p_before_event_id uuid
)
returns boolean
language sql
security definer
set search_path = public
as $$
  with boundary as (
    select id, coalesce(period, 1) as period, coalesce(elapsed_seconds, 0) as elapsed_seconds, created_at
    from public.events
    where id = p_before_event_id and match_id = p_match_id
  ),
  player_record as (
    select name
    from public.players
    where id = p_player_id and team_id = p_team_id
  ),
  last_involvement as (
    select (event.player_id = p_player_id) as entered
    from public.events event
    cross join boundary
    cross join player_record
    where event.match_id = p_match_id
      and event.type = 'sub'
      and event.side = case
        when p_team_id = (select home_id from public.matches where id = p_match_id) then 'home'
        else 'away'
      end
      and (
        event.player_id = p_player_id
        or event.substitution_out_player_id = p_player_id
        or (event.substitution_out_player_id is null
            and lower(btrim(coalesce(event.assist, ''))) = lower(btrim(player_record.name)))
      )
      and (
        coalesce(event.period, 1),
        coalesce(event.elapsed_seconds, 0),
        event.created_at,
        event.id
      ) <= (
        boundary.period,
        boundary.elapsed_seconds,
        boundary.created_at,
        boundary.id
      )
    order by coalesce(event.period, 1) desc, coalesce(event.elapsed_seconds, 0) desc, event.created_at desc, event.id desc
    limit 1
  )
  select coalesce(
    (select entered from last_involvement),
    exists (
      select 1
      from public.match_lineups
      where match_id = p_match_id
        and team_id = p_team_id
        and player_id = p_player_id
        and role = 'starter'
    )
  );
$$;

-- Swap two current players without changing the original XI, creating a substitution, or touching the score.
create or replace function public.swap_match_players(
  p_match_id uuid,p_team_id uuid,p_first_player_id uuid,p_second_player_id uuid
)
returns void language plpgsql security definer set search_path=public as $$
declare
  v_match public.matches%rowtype;
  v_state jsonb;
  v_period integer;
  v_elapsed integer;
begin
  if not coalesce(public.can_score_match(p_match_id),false) then raise exception 'Not authorised to score this match'; end if;
  select * into v_match from public.matches where id=p_match_id for update;
  if not found or v_match.locked_at is not null or v_match.status not in ('live','ht','et_live','et_ht')
    or v_match.operation_mode='retrospective' then raise exception 'Position changes require a live match'; end if;
  if p_first_player_id is null or p_second_player_id is null or p_first_player_id=p_second_player_id then raise exception 'Select two different players'; end if;
  v_state:=public.match_lineup_membership(p_match_id,p_team_id);
  if not ((v_state->'on_field') ? p_first_player_id::text and (v_state->'on_field') ? p_second_player_id::text) then
    raise exception 'Both players must still be on the pitch';
  end if;
  v_period:=greatest(coalesce(v_match.current_period,1),1);
  v_elapsed:=coalesce(v_match.clock_elapsed_seconds,0);
  if v_match.status in ('ht','et_ht') then
    v_period:=v_period+1;
    select case when v_match.status='ht' then coalesce(c.match_duration_minutes,90)*30
      else coalesce(c.match_duration_minutes,90)*60+coalesce(c.extra_time_minutes,30)*30 end into v_elapsed
      from public.matches m left join public.competitions c on c.id=m.competition_id where m.id=p_match_id;
  elsif v_match.clock_started_at is not null then
    v_elapsed:=v_elapsed+greatest(0,floor(extract(epoch from (clock_timestamp()-v_match.clock_started_at)))::int);
  end if;
  insert into public.match_tactical_swaps(match_id,team_id,first_player_id,second_player_id,period,elapsed_seconds)
    values(p_match_id,p_team_id,p_first_player_id,p_second_player_id,v_period,v_elapsed);
  insert into public.audit_logs(organization_id,match_id,actor_id,action,details)
    values(v_match.organization_id,p_match_id,auth.uid(),'match.lineup.positions_swapped',
      jsonb_build_object('team_id',p_team_id,'first_player_id',p_first_player_id,'second_player_id',p_second_player_id));
end;
$$;
revoke all on function public.swap_match_players(uuid,uuid,uuid,uuid) from public, anon;
grant execute on function public.swap_match_players(uuid,uuid,uuid,uuid) to authenticated;

-- Substitutions use the existing event writer and exact player IDs.
-- At half-time record the exchange at the start of the incoming period, without restarting the match clock.
create or replace function public.record_lineup_substitution(
  p_match_id uuid,p_side text,p_incoming_id uuid,p_outgoing_id uuid,
  p_display_minute integer default null,p_elapsed_seconds integer default null,p_period integer default null
)
returns public.events language plpgsql security definer set search_path=public as $$
declare
  v_match public.matches%rowtype;
  v_state jsonb;
  v_team uuid;
  v_in_name text;
  v_out_name text;
  v_event public.events%rowtype;
  v_period integer;
  v_elapsed integer;
  v_minute integer;
  v_variant text;
begin
  if not coalesce(public.can_score_match(p_match_id),false) then raise exception 'Not authorised to score this match'; end if;
  select * into v_match from public.matches where id=p_match_id for update;
  if not found or v_match.locked_at is not null or
    (v_match.status not in ('live','ht','et_live','et_ht') and not (v_match.status='ft' and (v_match.operation_mode='retrospective' or v_match.reopened_at is not null))) then
    raise exception 'Substitutions require an active playing period or retrospective correction';
  end if;
  if p_side is null or p_side not in ('home','away') or p_incoming_id is null or p_outgoing_id is null or p_incoming_id=p_outgoing_id then
    raise exception 'Select one player coming on and one going off';
  end if;
  if v_match.operation_mode='retrospective' and (p_period is null or p_elapsed_seconds is null or p_display_minute is null) then
    raise exception 'Select the substitution minute';
  end if;
  if v_match.operation_mode <> 'retrospective' and (p_period is not null or p_elapsed_seconds is not null or p_display_minute is not null) then
    raise exception 'Manual event times require retrospective recording';
  end if;
  v_team:=case when p_side='home' then v_match.home_id else v_match.away_id end;
  v_state:=public.match_lineup_membership(p_match_id,v_team,p_period,p_elapsed_seconds);
  if not ((v_state->'on_field') ? p_outgoing_id::text and (v_state->'bench') ? p_incoming_id::text) then
    raise exception 'Select a current on-field player and an unused announced substitute';
  end if;
  select name into strict v_in_name from public.players where id=p_incoming_id and team_id=v_team;
  select name into strict v_out_name from public.players where id=p_outgoing_id and team_id=v_team;

  if p_period is not null then
    v_event:=public.record_match_event_at(p_match_id,'sub',p_side,p_incoming_id,v_in_name,v_out_name,null,null,null,null,
      p_display_minute,p_elapsed_seconds,p_period);
  elsif v_match.status in ('ht','et_ht') then
    v_period:=greatest(coalesce(v_match.current_period,1),1)+1;
    select case when v_match.status='ht' then coalesce(c.match_duration_minutes,90)*30
      else coalesce(c.match_duration_minutes,90)*60+coalesce(c.extra_time_minutes,30)*30 end into v_elapsed
      from public.matches m left join public.competitions c on c.id=m.competition_id where m.id=p_match_id;
    v_minute:=greatest(1,floor(v_elapsed/60.0)::int+1);
    v_variant:=public.next_commentary_variant(p_match_id,'substitution',4);
    insert into public.events(match_id,minute,display_minute,elapsed_seconds,period,type,side,player_id,player,assist,
      substitution_out_player_id,commentary_variant_key,automatic_stats_applied,recorded_by,home_score_after,away_score_after)
    values(p_match_id,v_minute,v_minute,v_elapsed,v_period,'sub',p_side,p_incoming_id,v_in_name,v_out_name,
      p_outgoing_id,v_variant,false,auth.uid(),v_match.home_score,v_match.away_score) returning * into v_event;
    insert into public.audit_logs(organization_id,match_id,actor_id,action,details)
      values(v_match.organization_id,p_match_id,auth.uid(),'match.event.recorded',
        jsonb_build_object('event_id',v_event.id,'type','sub','side',p_side,'commentary_variant_key',v_variant));
  else
    v_event:=public.record_match_event(p_match_id,'sub',p_side,p_incoming_id,v_in_name,v_out_name,null,null,null,null);
  end if;
  update public.events set substitution_out_player_id=p_outgoing_id where id=v_event.id returning * into v_event;
  return v_event;
end;
$$;
revoke all on function public.record_lineup_substitution(uuid,text,uuid,uuid,integer,integer,integer) from public, anon;
grant execute on function public.record_lineup_substitution(uuid,text,uuid,uuid,integer,integer,integer) to authenticated;

do $$
begin
  if exists(select 1 from pg_publication where pubname='supabase_realtime')
    and not exists(select 1 from pg_publication_tables where pubname='supabase_realtime'
      and schemaname='public' and tablename='match_tactical_swaps') then
    alter publication supabase_realtime add table public.match_tactical_swaps;
  end if;
end;
$$;
commit;
