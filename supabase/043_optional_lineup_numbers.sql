-- 043: Optional match-specific shirt numbers.
-- Retains the same RPC signature and captain wrapper; no existing data changes.
begin;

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
  -- Missing numbers are stored as NULL, with one slot per selected player.
  -- Accept a null or empty array as an entirely unnumbered lineup.
  if cardinality(v_numbers) = 0 then
    v_numbers := array_fill(null::integer, array[cardinality(v_all_players)]);
  end if;
  if array_ndims(v_numbers) <> 1
     or cardinality(v_numbers) <> cardinality(v_all_players) then
    raise exception 'Provide one shirt number or blank for each selected match player';
  end if;
  if exists (select 1 from unnest(v_numbers) n where n is not null and n not between 1 and 99) then
    raise exception 'Enter a shirt number from 1 to 99, or leave it blank';
  end if;
  if (select count(distinct n) from unnest(v_numbers) n) <> (select count(n) from unnest(v_numbers) n) then
    raise exception 'Entered shirt numbers must be unique within the team lineup';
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

notify pgrst, 'reload schema';
commit;
