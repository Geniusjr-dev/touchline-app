-- Migration 034: tournament statistics and safe event-created player identities.
-- Requires migration 033. No fixtures, scores or existing player records are rewritten.
begin;
alter table public.competitions add column if not exists allow_event_players boolean not null default false;
alter table public.players add column if not exists event_registered boolean not null default false;
alter table public.events add column if not exists assist_player_id uuid references public.players(id) on delete set null;
create index if not exists events_assist_player_id_idx on public.events(assist_player_id) where assist_player_id is not null;

-- Completed matches can be attributed only while their own competition/edition has remaining fixtures.
create or replace function public.competition_has_remaining_matches(p_match_id uuid)
returns boolean language sql stable security definer set search_path=public as $$
  select exists (
    select 1 from public.matches target
    join public.competitions c on c.id=target.competition_id
    where target.id=p_match_id and c.competition_type in ('league','tournament')
      and (target.edition_id is null or exists(select 1 from public.tournament_editions te where te.id=target.edition_id and te.competition_id=c.id and not coalesce(te.completed,false)))
      and exists(select 1 from public.matches remaining where remaining.competition_id=target.competition_id
        and remaining.edition_id is not distinct from target.edition_id and remaining.id<>target.id
        and remaining.status in ('scheduled','live','ht','et_live','et_ht','postponed'))
  );
$$;
revoke all on function public.competition_has_remaining_matches(uuid) from public;

-- Private helper: caller has already validated match status; enforce scope again here.
-- Team row lock serialises name lookup and creation by competing scorers.
create or replace function public.resolve_event_player(p_match_id uuid,p_team_id uuid,p_name text,p_number integer default null)
returns uuid language plpgsql security definer set search_path=public as $$
declare
  v_match public.matches%rowtype;
  v_name text := regexp_replace(btrim(coalesce(p_name,'')), '[[:space:]]+', ' ', 'g');
  v_ids uuid[];
  v_id uuid;
begin
  if not coalesce(public.can_score_match(p_match_id),false) then raise exception 'Not authorised to score this match'; end if;
  select * into v_match from public.matches where id=p_match_id;
  if not found or p_team_id is null or (p_team_id is distinct from v_match.home_id and p_team_id is distinct from v_match.away_id) then raise exception 'Invalid team'; end if;
  if not exists(select 1 from public.competitions where id=v_match.competition_id and allow_event_players) then raise exception 'Quick player registration is not enabled for this competition'; end if;
  if exists(select 1 from public.match_lineups where match_id=p_match_id and team_id=p_team_id) then raise exception 'This team has a published lineup. Select an eligible player'; end if;
  if char_length(v_name) not between 2 and 100 or v_name ~ '[[:cntrl:]]' or (p_number is not null and p_number not between 1 and 99) then raise exception 'Enter a valid name and optional shirt number'; end if;
  perform 1 from public.teams where id=p_team_id and organization_id=v_match.organization_id for update;
  if not found then raise exception 'Team is outside the scoring organisation'; end if;
  select array_agg(id) into v_ids from public.players where team_id=p_team_id
    and (lower(regexp_replace(btrim(name),'[[:space:]]+',' ','g'))=lower(v_name)
      or lower(regexp_replace(btrim(coalesce(display_name,'')),'[[:space:]]+',' ','g'))=lower(v_name));
  if coalesce(cardinality(v_ids),0)>1 then raise exception 'Several players match that name. Select the correct existing player instead'; end if;
  if cardinality(v_ids)=1 then
    if p_number is not null and exists(select 1 from public.players where id=v_ids[1] and number is not null and number<>p_number) then
      raise exception 'The name already exists with another shirt number. Select the correct player or ask an administrator to review it';
    end if;
    return v_ids[1];
  end if;
  insert into public.players(team_id,name,display_name,number,position,event_registered)
    values(p_team_id,v_name,left(v_name,24),p_number,null,true) returning id into v_id;
  return v_id;
end; $$;
revoke all on function public.resolve_event_player(uuid,uuid,text,integer) from public;

-- A name added from an event is not a verified roster entry for strict competitions.
create or replace function public.check_event_player_lineup()
returns trigger language plpgsql security definer set search_path=public as $$
begin
  if exists(select 1 from public.players where id=new.player_id and event_registered)
    and not exists(select 1 from public.matches m join public.competitions c on c.id=m.competition_id where m.id=new.match_id and c.allow_event_players) then
    raise exception 'Confirm this event-created player in the team squad before registering a lineup';
  end if;
  return new;
end; $$;
revoke all on function public.check_event_player_lineup() from public;
drop trigger if exists touchline_event_player_lineup on public.match_lineups;
create trigger touchline_event_player_lineup before insert or update of player_id,match_id on public.match_lineups for each row execute function public.check_event_player_lineup();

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
    if v_goal_type <> 'normal_goal' or v_player_id is null or v_assist_id=v_player_id then
      raise exception 'An assist requires a different player and a normal goal';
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

-- Keep the older RPC compatible while routing it through the same safeguards.
create or replace function public.attribute_match_goal(p_event_id uuid,p_player_id uuid default null,p_assist_id uuid default null,p_goal_type text default 'normal_goal')
returns public.events language sql security definer set search_path=public as $$
  select public.attribute_match_goal_details(p_event_id,p_player_id,p_assist_id,p_goal_type,null,null,null);
$$;
revoke all on function public.attribute_match_goal_details(uuid,uuid,uuid,text,text,integer,text) from public;
grant execute on function public.attribute_match_goal_details(uuid,uuid,uuid,text,text,integer,text) to authenticated;
revoke all on function public.attribute_match_goal(uuid,uuid,uuid,text) from public;
grant execute on function public.attribute_match_goal(uuid,uuid,uuid,text) to authenticated;

create or replace function public.join_match_in_progress(
  p_match_id uuid, p_home_kit_color text, p_away_kit_color text,
  p_period integer, p_elapsed_seconds integer, p_half_time boolean, p_events jsonb
) returns public.matches
language plpgsql security definer set search_path = public as $$
declare
  v_match public.matches%rowtype;
  v_event public.events%rowtype;
  v_duration integer;
  v_half integer;
  v_item jsonb;
  v_period integer;
  v_elapsed integer;
  v_minute integer;
  v_type text;
  v_side text;
  v_team uuid;
  v_scorer_team uuid;
  v_player uuid;
  v_other uuid;
  v_assist text;
  v_goal_type text;
  v_start integer;
  v_end integer;
begin
  if not coalesce(public.can_score_match(p_match_id), false) then
    raise exception 'You are not assigned to score this match';
  end if;
  select * into v_match from public.matches where id = p_match_id for update;
  if not found or v_match.status <> 'scheduled' or v_match.home_id is null or v_match.away_id is null then
    raise exception 'Only an unstarted match with two assigned teams can be joined';
  end if;
  if exists (select 1 from public.events where match_id = p_match_id)
     or coalesce(v_match.home_score,0) <> 0 or coalesce(v_match.away_score,0) <> 0 then
    raise exception 'This match already contains scoring records. Reload before proceeding';
  end if;
  select coalesce(c.match_duration_minutes,90) into v_duration
  from public.matches mm left join public.competitions c on c.id=mm.competition_id where mm.id=p_match_id;
  v_half := v_duration * 30;
  if p_period is null or p_period not in (1,2) or p_half_time is null or (p_half_time and p_period <> 1) then
    raise exception 'Choose first half, half-time or second half';
  end if;
  v_start := case when p_half_time or p_period=2 then v_half else 0 end;
  v_end := case when p_period=1 then v_half else v_duration*60 end;
  if p_elapsed_seconds is null or p_elapsed_seconds not between v_start and v_end+2700 then
    raise exception 'The match clock is outside the selected period';
  end if;
  if p_events is null or jsonb_typeof(p_events) <> 'array' then raise exception 'Invalid event list'; end if;
  if jsonb_array_length(p_events)>150 then raise exception 'Too many earlier events'; end if;
  if p_home_kit_color is null or p_away_kit_color is null then raise exception 'Choose both kits'; end if;

  -- Existing scoring routines enforce kit, team, event and permission rules.
  -- All temporary states and events are uncommitted until this RPC finishes.
  perform public.start_retrospective_match(p_match_id,p_home_kit_color,p_away_kit_color);
  for v_item in select entry.value from jsonb_array_elements(p_events) with ordinality as entry(value, ordinal)
    order by (entry.value->>'period')::integer, (entry.value->>'elapsedSeconds')::integer, entry.ordinal
  loop
    v_period := (v_item->>'period')::integer;
    v_elapsed := (v_item->>'elapsedSeconds')::integer;
    v_minute := (v_item->>'displayMinute')::integer;
    v_type := v_item->>'type';
    v_side := v_item->>'side';
    v_goal_type := coalesce(v_item->>'goalType','normal_goal');
    if v_period is null or v_period not in (1,2) or v_period>p_period
       or v_elapsed is null or v_minute is null or v_minute<1
       or v_elapsed <> (v_minute-1)*60+1
       or v_type is null or v_type not in ('goal','yellow','red','miss','sub')
       or v_side is null or v_side not in ('home','away') then raise exception 'Invalid earlier event'; end if;
    v_start := case when v_period=1 then 0 else v_half end;
    v_end := case when v_period=1 then v_half else v_duration*60 end;
    if v_elapsed not between v_start and v_end+2700 or (v_period=p_period and v_elapsed>p_elapsed_seconds) then
      raise exception 'An earlier event is outside the selected match time';
    end if;
    v_team := case when v_side='home' then v_match.home_id else v_match.away_id end;
    v_player := nullif(v_item->>'playerId','')::uuid;
    v_other := nullif(v_item->>'otherId','')::uuid;
    v_scorer_team := case when v_type='goal' and v_goal_type='own_goal' then case when v_side='home' then v_match.away_id else v_match.home_id end else v_team end;
    if nullif(btrim(v_item->>'quickName'),'') is not null then
      if v_player is not null or v_type not in ('goal','yellow','red','miss') or coalesce(v_item->>'recipientType','player')='team_official' then raise exception 'Invalid quick player entry'; end if;
      v_player := public.resolve_event_player(p_match_id,v_scorer_team,v_item->>'quickName',nullif(v_item->>'quickNumber','')::integer);
    end if;
    if nullif(btrim(v_item->>'quickAssist'),'') is not null then
      if v_other is not null or v_type<>'goal' or v_goal_type<>'normal_goal' or v_player is null then raise exception 'Invalid quick assist entry'; end if;
      v_other := public.resolve_event_player(p_match_id,v_team,v_item->>'quickAssist',null);
    end if;
    v_assist := null;
    if v_other is not null then
      if v_type not in ('sub','goal') or (v_type='goal' and v_goal_type<>'normal_goal') or v_other=v_player then
        raise exception 'Invalid second player';
      end if;
      select name into v_assist from public.players where id=v_other and team_id=v_team;
      if not found then raise exception 'The second player is not in the team squad'; end if;
    end if;
    if v_type='sub' and (v_player is null or v_other is null) then raise exception 'Select both substitution players'; end if;
    v_event := public.record_match_event_at(p_match_id,v_type,v_side,v_player,null,v_assist,
      v_goal_type,v_item->>'cardType',null,v_item->>'recipientType',v_minute,v_elapsed,v_period);
    update public.events set historical_entry=true, created_at=clock_timestamp(), assist_player_id=case when v_type='goal' then v_other else null end where id=v_event.id;
  end loop;
  -- Preserve the entered order for same-minute events, including score commentary.
  with running as (
    select e.id,
      count(*) filter(where e.type='goal' and e.side='home') over(order by e.period,e.elapsed_seconds,e.created_at,e.id)::integer as hs,
      count(*) filter(where e.type='goal' and e.side='away') over(order by e.period,e.elapsed_seconds,e.created_at,e.id)::integer as aws
    from public.events e where e.match_id=p_match_id
  )
  update public.events e set home_score_after=running.hs,away_score_after=running.aws from running where e.id=running.id;
  update public.matches set operation_mode='live', status=case when p_half_time then 'ht' else 'live' end,
    current_period=p_period, clock_elapsed_seconds=p_elapsed_seconds,
    clock_started_at=case when p_half_time then null else clock_timestamp() end
    where id=p_match_id returning * into v_match;
  insert into public.audit_logs(organization_id,match_id,actor_id,action,details)
    values(v_match.organization_id,p_match_id,auth.uid(),'match.joined_in_progress',
      jsonb_build_object('period',p_period,'elapsed_seconds',p_elapsed_seconds,'half_time',p_half_time,'historical_events',jsonb_array_length(p_events)));
  return v_match;
end; $$;


-- Live/manual card and missed-penalty entry: player creation and event recording are atomic.
create or replace function public.record_event_with_new_player(
  p_match_id uuid,p_type text,p_side text,p_name text,p_number integer,
  p_card_type text,p_card_reason text,p_recipient_type text,
  p_display_minute integer,p_elapsed_seconds integer,p_period integer)
returns public.events language plpgsql security definer set search_path=public as $$
declare
  v_match public.matches%rowtype;
  v_player uuid;
  v_team uuid;
begin
  if not coalesce(public.can_score_match(p_match_id),false) then raise exception 'Not authorised to score this match'; end if;
  if p_type is null or p_type not in ('yellow','red','miss') or p_side is null or p_side not in ('home','away') or coalesce(p_recipient_type,'player')<>'player' then raise exception 'Invalid quick player event'; end if;
  select * into v_match from public.matches where id=p_match_id for update;
  if not found or v_match.status not in ('live','et_live') then raise exception 'The match is not open for event recording'; end if;
  v_team := case when p_side='home' then v_match.home_id else v_match.away_id end;
  v_player := public.resolve_event_player(p_match_id,v_team,p_name,p_number);
  if p_display_minute is not null then
    return public.record_match_event_at(p_match_id,p_type,p_side,v_player,null,null,null,p_card_type,p_card_reason,p_recipient_type,p_display_minute,p_elapsed_seconds,p_period);
  end if;
  return public.record_match_event(p_match_id,p_type,p_side,v_player,null,null,null,p_card_type,p_card_reason,p_recipient_type);
end; $$;
revoke all on function public.record_event_with_new_player(uuid,text,text,text,integer,text,text,text,integer,integer,integer) from public;
grant execute on function public.record_event_with_new_player(uuid,text,text,text,integer,text,text,text,integer,integer,integer) to authenticated;

-- A default 50/50 row created automatically by a goal is not a recorded possession statistic.
alter table public.match_statistics add column if not exists manual_entry boolean not null default false;
-- Preserve older rows with clear evidence of non-automatic statistics. Exact historical default values cannot be distinguished.
update public.match_statistics set manual_entry=true where not manual_entry and (
  home_possession<>50 or away_possession<>50 or home_corners>0 or away_corners>0 or home_fouls>0 or away_fouls>0 or home_offsides>0 or away_offsides>0);
commit;
