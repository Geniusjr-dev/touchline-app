begin;

drop policy if exists "update own profile" on public.profiles;
alter table public.profiles drop constraint if exists profiles_role_check;
alter table public.profiles add constraint profiles_role_check
  check (role in ('admin', 'scorer', 'team_rep'));

create table if not exists public.team_representatives (
  team_id uuid primary key references public.teams(id) on delete cascade,
  user_id uuid not null unique references public.profiles(id) on delete cascade
);
alter table public.team_representatives enable row level security;
revoke all on public.team_representatives from public, anon, authenticated;
grant select on public.team_representatives to authenticated;
drop policy if exists "Read own team representative assignment" on public.team_representatives;
create policy "Read own team representative assignment" on public.team_representatives
  for select to authenticated using (
    user_id = auth.uid() or exists (
      select 1 from public.teams t where t.id = team_id and public.is_org_admin(t.organization_id)
    )
  );

-- Existing administration and scoring policies use this helper.
create or replace function public.is_active_user()
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and status = 'active' and role <> 'team_rep'
  );
$$;

create or replace function public.is_team_representative(p_team_id uuid)
returns boolean language sql stable security definer set search_path = public
as $$
  select exists (
    select 1 from public.team_representatives r
    join public.profiles p on p.id = r.user_id
    where r.team_id = p_team_id and p.id = auth.uid()
      and p.status = 'active' and p.role = 'team_rep'
  );
$$;

-- The account must already exist in Supabase Auth and be dedicated to this role.
create or replace function public.set_team_representative(p_team_id uuid, p_email text)
returns void language plpgsql security definer set search_path = public
as $$
declare
  v_org uuid;
  v_user uuid;
  v_role text;
begin
  select organization_id into v_org from public.teams where id = p_team_id for update;
  if not found or not public.is_org_admin(v_org) then
    raise exception 'Only this organization’s administrator can manage team access';
  end if;

  if nullif(btrim(p_email), '') is null then
    delete from public.team_representatives where team_id = p_team_id;
    return;
  end if;

  select p.id, p.role into strict v_user, v_role
  from auth.users u join public.profiles p on p.id = u.id
  where lower(u.email) = lower(btrim(p_email)) and p.status = 'active'
  for update of p;

  if v_role = 'admin'
    or exists (select 1 from public.organization_members where user_id = v_user and role = 'admin')
    or exists (select 1 from public.match_scorers where user_id = v_user)
    or exists (select 1 from public.organization_members where user_id = v_user and organization_id is distinct from v_org)
    or exists (select 1 from public.team_representatives where user_id = v_user and team_id <> p_team_id)
  then
    raise exception 'Use a separate account that is not assigned to another team, organization, or scoring role';
  end if;

  update public.profiles set role = 'team_rep' where id = v_user;
  delete from public.organization_members where user_id = v_user and organization_id = v_org;
  insert into public.team_representatives (team_id, user_id) values (p_team_id, v_user)
  on conflict (team_id) do update set user_id = excluded.user_id;
exception when no_data_found then
  raise exception 'Create an active account with this email in Supabase Authentication first';
end;
$$;

create or replace function public.save_team_rep_player(
  p_team_id uuid, p_player_id uuid, p_name text, p_number integer, p_position text
)
returns uuid language plpgsql security definer set search_path = public
as $$
declare v_id uuid;
begin
  if not public.is_team_representative(p_team_id) then
    raise exception 'You can only manage the squad assigned to your account';
  end if;
  if nullif(btrim(p_name), '') is null or char_length(p_name) > 120
    or (p_number is not null and p_number not between 1 and 99)
    or p_position is null or p_position not in ('Goalkeeper', 'Defender', 'Midfielder', 'Forward') then
    raise exception 'Enter a valid player name, shirt number and position';
  end if;

  if p_player_id is null then
    insert into public.players (team_id, name, number, position)
    values (p_team_id, btrim(p_name), p_number, p_position) returning id into v_id;
  else
    update public.players set name = btrim(p_name), number = p_number, position = p_position
    where id = p_player_id and team_id = p_team_id returning id into v_id;
    if not found then raise exception 'This player is not in your squad'; end if;
  end if;
  return v_id;
end;
$$;

revoke all on function public.is_team_representative(uuid) from public, anon;
revoke all on function public.set_team_representative(uuid, text) from public, anon;
revoke all on function public.save_team_rep_player(uuid, uuid, text, integer, text) from public, anon;
grant execute on function public.is_team_representative(uuid) to authenticated;
grant execute on function public.set_team_representative(uuid, text) to authenticated;
grant execute on function public.save_team_rep_player(uuid, uuid, text, integer, text) to authenticated;

create or replace function public.save_match_lineup_positions(
  p_match_id uuid,
  p_team_id uuid,
  p_formation text,
  p_starters uuid[],
  p_starter_slots integer[],
  p_substitutes uuid[]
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
  v_goalkeeper_id uuid;
begin
  select * into v_match
  from public.matches
  where id = p_match_id
  for update;

  if not found then
    raise exception 'This match was not found';
  end if;

  if not public.can_score_match(p_match_id) and not (
    public.is_team_representative(p_team_id)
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
    where selected.slot_index not between 0 and 10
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

  select selected.player_id into v_goalkeeper_id
  from unnest(v_starters, v_starter_slots) as selected(player_id, slot_index)
  where selected.slot_index = 0;

  if not exists (
    select 1
    from public.players
    where id = v_goalkeeper_id
      and team_id = p_team_id
      and lower(coalesce(position, '')) ~ '(goalkeeper|keeper|(^|[^a-z])gk([^a-z]|$))'
  ) then
    raise exception 'The goalkeeper position must contain a registered goalkeeper';
  end if;

  if exists (
    select 1
    from unnest(v_starters, v_starter_slots) as selected(player_id, slot_index)
    join public.players player on player.id = selected.player_id
    where selected.slot_index <> 0
      and lower(coalesce(player.position, '')) ~ '(goalkeeper|keeper|(^|[^a-z])gk([^a-z]|$))'
  ) then
    raise exception 'A goalkeeper cannot be assigned to an outfield position';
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
    slot_index
  )
  select
    p_match_id,
    p_team_id,
    selected.player_id,
    'starter',
    v_formation,
    selected.ordinality::integer,
    selected.slot_index
  from unnest(v_starters, v_starter_slots) with ordinality
    as selected(player_id, slot_index, ordinality);

  insert into public.match_lineups (
    match_id,
    team_id,
    player_id,
    role,
    formation,
    sort_order,
    slot_index
  )
  select
    p_match_id,
    p_team_id,
    selected.player_id,
    'substitute',
    v_formation,
    selected.ordinality::integer,
    null
  from unnest(v_substitutes) with ordinality
    as selected(player_id, ordinality);
end;
$$;

commit;
