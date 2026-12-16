-- Atomic late entry: no public writes until the authorised scorer submits.
begin;
alter table public.events add column if not exists historical_entry boolean not null default false;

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
    update public.events set historical_entry=true, created_at=clock_timestamp() where id=v_event.id;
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

create or replace function public.resync_live_match_clock(p_match_id uuid,p_period integer,p_elapsed_seconds integer)
returns public.matches language plpgsql security definer set search_path=public as $$
declare
  v_match public.matches%rowtype;
  v_duration integer;
  v_extra integer;
  v_start integer;
  v_end integer;
  v_previous integer;
begin
  if not coalesce(public.can_score_match(p_match_id),false) then raise exception 'You are not assigned to score this match'; end if;
  select * into v_match from public.matches where id=p_match_id for update;
  if not found or v_match.status not in ('live','et_live') or v_match.operation_mode<>'live'
     or p_period is null or p_period not between 1 and 4 or v_match.current_period is distinct from p_period then
    raise exception 'The match period changed or the match is not live. Reload and try again';
  end if;
  select coalesce(c.match_duration_minutes,90),coalesce(c.extra_time_minutes,30) into v_duration,v_extra
    from public.matches mm left join public.competitions c on c.id=mm.competition_id where mm.id=p_match_id;
  v_start := (array[0,v_duration*30,v_duration*60,v_duration*60+v_extra*30])[p_period];
  v_end := (array[v_duration*30,v_duration*60,v_duration*60+v_extra*30,(v_duration+v_extra)*60])[p_period];
  if p_elapsed_seconds is null or p_elapsed_seconds not between v_start and v_end+2700 then raise exception 'Clock time is outside this period'; end if;
  if exists(select 1 from public.events where match_id=p_match_id and period=p_period
      and coalesce(elapsed_seconds, greatest(0,coalesce(display_minute,minute,1)-1)*60)>p_elapsed_seconds) then
    raise exception 'The new clock cannot be earlier than an already recorded event';
  end if;
  v_previous := coalesce(v_match.clock_elapsed_seconds,0)+case when v_match.clock_started_at is null then 0 else greatest(0,floor(extract(epoch from clock_timestamp()-v_match.clock_started_at))::integer) end;
  update public.matches set clock_elapsed_seconds=p_elapsed_seconds,clock_started_at=clock_timestamp()
    where id=p_match_id returning * into v_match;
  insert into public.audit_logs(organization_id,match_id,actor_id,action,details)
    values(v_match.organization_id,p_match_id,auth.uid(),'match.clock_resynchronised',jsonb_build_object('period',p_period,'previous_seconds',v_previous,'new_seconds',p_elapsed_seconds));
  return v_match;
end; $$;
revoke all on function public.join_match_in_progress(uuid,text,text,integer,integer,boolean,jsonb) from public,anon;
revoke all on function public.resync_live_match_clock(uuid,integer,integer) from public,anon;
grant execute on function public.join_match_in_progress(uuid,text,text,integer,integer,boolean,jsonb) to authenticated;
grant execute on function public.resync_live_match_clock(uuid,integer,integer) to authenticated;
commit;
