-- Migration 035: event attribution repair. Requires migration 034.
-- Only attribution fields on existing events are edited; no results are unlocked.
begin;
create or replace function public.enable_match_event_players(p_match_id uuid)
returns boolean language plpgsql security definer set search_path=public as $$
declare
  v_match public.matches%rowtype;
begin
  select * into v_match from public.matches where id=p_match_id;
  if not found or not coalesce(public.is_org_admin(v_match.organization_id),false) then
    raise exception 'Only an administrator of this organisation may enable quick registration';
  end if;
  update public.competitions set allow_event_players=true
    where id=v_match.competition_id and organization_id=v_match.organization_id;
  if not found then raise exception 'Competition not found in your organisation'; end if;
  return true;
end; $$;
revoke all on function public.enable_match_event_players(uuid) from public;
grant execute on function public.enable_match_event_players(uuid) to authenticated;

create or replace function public.attribute_match_event_player(
  p_event_id uuid, p_player_id uuid default null, p_player_name text default null, p_player_number integer default null
) returns public.events language plpgsql security definer set search_path=public as $$
declare
  v_match_id uuid;
  v_match public.matches%rowtype;
  v_event public.events%rowtype;
  v_team_id uuid;
  v_player_id uuid := p_player_id;
  v_name text;
  v_quick boolean;
begin
  select match_id into v_match_id from public.events where id=p_event_id and type in ('yellow','red','miss');
  if not found or not coalesce(public.can_score_match(v_match_id),false) then
    raise exception 'Event not found or you are not authorised to score this match';
  end if;
  select * into v_match from public.matches where id=v_match_id for update;
  select * into v_event from public.events where id=p_event_id and match_id=v_match_id and type in ('yellow','red','miss') for update;
  if not found then raise exception 'This event no longer exists'; end if;
  if v_match.status='ft' then
    if not coalesce(public.is_org_admin(v_match.organization_id),false) then raise exception 'Only an administrator can edit completed-match events'; end if;
    if not public.competition_has_remaining_matches(v_match.id) then raise exception 'This competition or edition is finished'; end if;
  elsif v_match.status not in ('live','ht','et_live','et_ht') then
    raise exception 'Event attribution is unavailable for this match status';
  end if;
  if v_event.recipient_type='team_official' then raise exception 'This card was issued to a team official, not a player'; end if;
  if v_event.side not in ('home','away') then raise exception 'Invalid event team'; end if;
  v_team_id := case when v_event.side='home' then v_match.home_id else v_match.away_id end;
  select coalesce(c.allow_event_players,false) and not exists(select 1 from public.match_lineups ml where ml.match_id=v_match.id and ml.team_id=v_team_id)
    into v_quick from public.competitions c where c.id=v_match.competition_id;
  if nullif(btrim(p_player_name),'') is not null then
    if v_player_id is not null then raise exception 'Select an existing player or enter a name, not both'; end if;
    v_player_id := public.resolve_event_player(v_match.id,v_team_id,p_player_name,p_player_number);
  end if;
  if v_player_id is null then raise exception 'Choose a player or enter a name'; end if;
  select p.name into v_name from public.players p where p.id=v_player_id and p.team_id=v_team_id;
  if not found then raise exception 'Player is not registered with the correct team'; end if;
  -- A penalty taker must have been on the field, unless the competition allows event-only registration and no lineup exists.
  if v_event.type='miss' and not coalesce(v_quick,false) and not coalesce(public.match_player_was_on_field(v_match.id,v_team_id,v_player_id,p_event_id),false) then
    raise exception 'Select a player who was on the field for the penalty';
  end if;
  -- Cards may be given to substitutes or substituted players, so do not require on-field status.
  if v_event.type in ('yellow','red') and not coalesce(v_quick,false) and exists(select 1 from public.players p where p.id=v_player_id and p.event_registered) and not exists(select 1 from public.match_lineups ml where ml.match_id=v_match.id and ml.team_id=v_team_id and ml.player_id=v_player_id) then
    raise exception 'Confirm this player in the squad before assigning the card';
  end if;
  update public.events set player_id=v_player_id, player=v_name, attributed_at=clock_timestamp(), attributed_by=auth.uid()
    where id=p_event_id returning * into v_event;
  insert into public.audit_logs(organization_id,match_id,actor_id,action,details)
    values(v_match.organization_id,v_match.id,auth.uid(),'match.event.player_attributed',jsonb_build_object('event_id',p_event_id,'player_id',v_player_id,'event_type',v_event.type));
  return v_event;
end; $$;
revoke all on function public.attribute_match_event_player(uuid,uuid,text,integer) from public;
grant execute on function public.attribute_match_event_player(uuid,uuid,text,integer) to authenticated;

-- Permit known assists even when the scorer has not yet been identified.
create or replace function public.attribute_match_goal_details(
  p_event_id uuid,
  p_player_id uuid default null,
  p_assist_id uuid default null,
  p_goal_type text default 'normal_goal',
  p_player_name text default null,
  p_player_number integer default null,
  p_assist_name text default null
)
returns public.events
language plpgsql
security definer
set search_path = public
as $$
declare
  v_event public.events%rowtype;
  v_match public.matches%rowtype;
  v_goal_type text := coalesce(nullif(btrim(coalesce(p_goal_type, '')), ''), 'normal_goal');
  v_previous_goal_type text;
  v_scoring_team_id uuid;
  v_scorer_team_id uuid;
  v_player_name text;
  v_assist_name text;
  v_variant_prefix text;
  v_competition public.competitions%rowtype;
  v_quick boolean;
  v_match_id uuid;
  v_player_id uuid := p_player_id;
  v_assist_id uuid := p_assist_id;
begin
  select match_id into v_match_id from public.events where id = p_event_id and type = 'goal';
  if not found or not coalesce(public.can_score_match(v_match_id),false) then
    raise exception 'Goal not found or you are not assigned to score this match';
  end if;
  select * into v_match from public.matches where id = v_match_id for update;
  select * into v_event from public.events where id = p_event_id and match_id = v_match_id and type = 'goal' for update;
  if not found then raise exception 'The goal no longer exists'; end if;
  select * into v_competition from public.competitions where id = v_match.competition_id;
  v_quick := coalesce(v_competition.allow_event_players,false);
  if v_match.status = 'ft' then
    if not coalesce(public.is_org_admin(v_match.organization_id),false) then
      raise exception 'Only an administrator may edit completed-match goal details';
    end if;
    if not public.competition_has_remaining_matches(v_match.id) then
      raise exception 'The competition or edition is finished; historical results remain locked';
    end if;
    -- Correct names on an existing goal only; never reopen the match or change its result.
  elsif v_match.status not in ('live','ht','et_live','et_ht') then
    raise exception 'Goal attribution is unavailable for this match status';
  end if;

  if v_goal_type = 'direct_goal' then
    v_goal_type := 'normal_goal';
  end if;
  if v_goal_type not in ('normal_goal', 'penalty', 'own_goal', 'free_kick') then
    raise exception 'Unsupported goal type';
  end if;

  v_scoring_team_id := case when v_event.side = 'home' then v_match.home_id else v_match.away_id end;
  v_scorer_team_id := case
    when v_goal_type = 'own_goal' and v_event.side = 'home' then v_match.away_id
    when v_goal_type = 'own_goal' and v_event.side = 'away' then v_match.home_id
    else v_scoring_team_id
  end;

  if nullif(btrim(p_player_name),'') is not null then
    if v_player_id is not null then raise exception 'Select a player or enter a new name, not both'; end if;
    v_player_id := public.resolve_event_player(v_match.id,v_scorer_team_id,p_player_name,p_player_number);
  end if;
  if nullif(btrim(p_assist_name),'') is not null then
    if v_assist_id is not null then raise exception 'Select an assister or enter a new name, not both'; end if;
    v_assist_id := public.resolve_event_player(v_match.id,v_scoring_team_id,p_assist_name,null);
  end if;
  if v_player_id is not null then
    select name into v_player_name from public.players where id=v_player_id and team_id=v_scorer_team_id;
    if not found then raise exception 'The selected scorer is not in the correct team'; end if;
    if not (v_quick and not exists(select 1 from public.match_lineups where match_id=v_match.id and team_id=v_scorer_team_id))
      and not coalesce(public.match_player_was_on_field(v_match.id,v_scorer_team_id,v_player_id,p_event_id),false) then
      raise exception 'Only a player who was on the field can be credited with this goal';
    end if;
  end if;
  if v_assist_id is not null then
    if v_goal_type <> 'normal_goal' or v_assist_id=v_player_id then
      raise exception 'An assist must be for a normal goal and cannot be credited to the scorer';
    end if;
    select name into v_assist_name from public.players where id=v_assist_id and team_id=v_scoring_team_id;
    if not found then raise exception 'The selected assister is not in the scoring team'; end if;
    if not (v_quick and not exists(select 1 from public.match_lineups where match_id=v_match.id and team_id=v_scoring_team_id))
      and not coalesce(public.match_player_was_on_field(v_match.id,v_scoring_team_id,v_assist_id,p_event_id),false) then
      raise exception 'Only a player who was on the field can be credited with the assist';
    end if;
  end if;

  v_previous_goal_type := coalesce(v_event.goal_type, 'normal_goal');

  if v_event.automatic_stats_applied and v_previous_goal_type <> v_goal_type then
    update public.match_statistics
    set
      home_total_shots = greatest(0, home_total_shots + case
        when v_event.side = 'home' and v_previous_goal_type = 'own_goal' and v_goal_type <> 'own_goal' then 1
        when v_event.side = 'home' and v_previous_goal_type <> 'own_goal' and v_goal_type = 'own_goal' then -1
        else 0 end),
      away_total_shots = greatest(0, away_total_shots + case
        when v_event.side = 'away' and v_previous_goal_type = 'own_goal' and v_goal_type <> 'own_goal' then 1
        when v_event.side = 'away' and v_previous_goal_type <> 'own_goal' and v_goal_type = 'own_goal' then -1
        else 0 end),
      home_shots_on_target = greatest(0, home_shots_on_target + case
        when v_event.side = 'home' and v_previous_goal_type = 'own_goal' and v_goal_type <> 'own_goal' then 1
        when v_event.side = 'home' and v_previous_goal_type <> 'own_goal' and v_goal_type = 'own_goal' then -1
        else 0 end),
      away_shots_on_target = greatest(0, away_shots_on_target + case
        when v_event.side = 'away' and v_previous_goal_type = 'own_goal' and v_goal_type <> 'own_goal' then 1
        when v_event.side = 'away' and v_previous_goal_type <> 'own_goal' and v_goal_type = 'own_goal' then -1
        else 0 end),
      updated_by = auth.uid(),
      updated_at = clock_timestamp()
    where match_id = v_event.match_id;
  end if;

  v_variant_prefix := case
    when v_goal_type = 'own_goal' then 'own_goal'
    when v_goal_type = 'penalty' then 'penalty_goal'
    when v_goal_type = 'free_kick' then 'free_kick_goal'
    else 'normal_general'
  end;

  update public.events
  set
    player_id = v_player_id,
    assist_player_id = v_assist_id,
    player = v_player_name,
    assist = v_assist_name,
    goal_type = v_goal_type,
    commentary_variant_key = public.next_commentary_variant(v_event.match_id, v_variant_prefix, 4),
    attributed_at = clock_timestamp(),
    attributed_by = auth.uid()
  where id = p_event_id
  returning * into v_event;

  insert into public.audit_logs (organization_id, match_id, actor_id, action, details)
  values (
    v_match.organization_id,
    v_match.id,
    auth.uid(),
    'match.goal.attributed',
    jsonb_build_object(
      'event_id', p_event_id,
      'player_id', v_player_id,
      'assist_id', v_assist_id,
      'goal_type', v_goal_type
    )
  );

  return v_event;
end;
$$;


revoke all on function public.attribute_match_goal_details(uuid,uuid,uuid,text,text,integer,text) from public;
grant execute on function public.attribute_match_goal_details(uuid,uuid,uuid,text,text,integer,text) to authenticated;
commit;
