begin;

create or replace function public.correct_match_event_time(
  p_event_id uuid,
  p_period integer,
  p_display_minute integer,
  p_expected_period integer,
  p_expected_display_minute integer,
  p_expected_minute integer,
  p_expected_elapsed_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path=public
as $$
declare
  v_match_id uuid;
  v_match public.matches%rowtype;
  v_old public.events%rowtype;
  v_new public.events%rowtype;
  v_duration integer;
  v_extra integer;
  v_last integer;
  v_start integer;
  v_end integer;
  v_elapsed integer;
  v_old_period integer;
  v_old_elapsed integer;
  v_clock integer;
  v_team uuid;
  v_player_team uuid;
  v_assist_ids uuid[];
  v_on_field jsonb;
  v_lineup_change boolean;
  v_crosses_goal boolean;
  v_lineup_conflict boolean;
  v_home_goals integer;
  v_away_goals integer;
  v_score_complete boolean;
begin
  select match_id into v_match_id from public.events
    where id=p_event_id and type in ('goal','yellow','red','miss','sub');
  if not found or not coalesce(public.can_score_match(v_match_id),false) then
    raise exception 'Event not found or you are not assigned to score this match';
  end if;

  select * into v_match from public.matches where id=v_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  select * into v_old from public.events where id=p_event_id and match_id=v_match_id
    and type in ('goal','yellow','red','miss','sub') for update;
  if not found then raise exception 'The event no longer exists'; end if;

  if v_match.status='ft' then
    if not coalesce(public.is_org_admin(v_match.organization_id),false) then
      raise exception 'Only an administrator can revise event times after full time';
    end if;
  elsif v_match.status not in ('live','ht','et_live','et_ht') then
    raise exception 'Event times cannot be revised for this match status';
  end if;

  if v_old.period is distinct from p_expected_period
     or v_old.display_minute is distinct from p_expected_display_minute
     or v_old.minute is distinct from p_expected_minute
     or v_old.elapsed_seconds is distinct from p_expected_elapsed_seconds then
    raise exception 'The event time changed. Close the editor and try again';
  end if;

  v_last := case when v_match.current_period between 1 and 4 then v_match.current_period
                 when v_match.status='ft' then 2 else 1 end;
  if p_period is null or p_period not between 1 and v_last then
    raise exception 'Select a period that has been played';
  end if;
  select coalesce(c.match_duration_minutes,90),coalesce(c.extra_time_minutes,30)
    into v_duration,v_extra from public.matches m
    left join public.competitions c on c.id=m.competition_id where m.id=v_match_id;
  v_start := (array[0,v_duration*30,v_duration*60,v_duration*60+v_extra*30])[p_period];
  v_end := (array[v_duration*30,v_duration*60,v_duration*60+v_extra*30,(v_duration+v_extra)*60])[p_period];

  if p_display_minute is null or p_display_minute not between v_start/60+1 and (v_end+59)/60+45 then
    raise exception 'The event minute is outside the selected period';
  end if;
  v_elapsed := greatest(v_start+1,(p_display_minute-1)*60+1);
  if v_elapsed>v_end+2700 then raise exception 'The event time is outside the selected period'; end if;

  v_old_period := coalesce(v_old.period,1);
  v_old_elapsed := coalesce(v_old.elapsed_seconds,coalesce(v_old.display_minute,v_old.minute,1)*60);
  if p_period=v_old_period and p_display_minute=coalesce(v_old.display_minute,v_old.minute) then
    return true;
  end if;

  -- Allow old timestamps to move backwards even when an incorrect clock
  -- is still stopped. Later timestamps in the current live period cannot
  -- move ahead of the running clock.
  if v_match.operation_mode='live' and v_match.status<>'ft' and p_period=v_last then
    v_clock := coalesce(v_match.clock_elapsed_seconds,0)
      + case when v_match.clock_started_at is null then 0
        else greatest(0,floor(extract(epoch from clock_timestamp()-v_match.clock_started_at))::integer) end;
    if v_elapsed>v_clock and (p_period,v_elapsed)>(v_old_period,v_old_elapsed) then
      raise exception 'The new event time is ahead of the live clock. Correct the clock first';
    end if;
  end if;

  v_team := case when v_old.side='home' then v_match.home_id else v_match.away_id end;
  v_lineup_change := v_old.type='sub' or
    (v_old.type='red' and coalesce(v_old.recipient_type,'player')<>'team_official');

  -- Moving a substitution/dismissal across other changes can alter the
  -- replayed lineup. Do not silently change the order of these actions.
  with crossed as (
    select e.* from public.events e where e.match_id=v_match_id and e.id<>p_event_id
      and (
        (coalesce(e.period,1),coalesce(e.elapsed_seconds,coalesce(e.display_minute,e.minute,1)*60),e.created_at,e.id)
          < (v_old_period,v_old_elapsed,v_old.created_at,v_old.id)
      ) is distinct from (
        (coalesce(e.period,1),coalesce(e.elapsed_seconds,coalesce(e.display_minute,e.minute,1)*60),e.created_at,e.id)
          < (p_period,v_elapsed,v_old.created_at,v_old.id)
      )
  )
  select coalesce(bool_or(e.type='goal'),false),
         coalesce(bool_or(
           (v_lineup_change and e.side=v_old.side and
             (e.type='sub' or (e.type='red' and coalesce(e.recipient_type,'player')<>'team_official')))
           or (v_lineup_change and e.type in ('goal','miss') and
             (e.player_id in (v_old.player_id,v_old.substitution_out_player_id)
              or (e.side=v_old.side and
                  (nullif(lower(btrim(e.player)),'') in (lower(btrim(v_old.player)),lower(btrim(v_old.assist)))
                   or nullif(lower(btrim(e.assist)),'') in (lower(btrim(v_old.player)),lower(btrim(v_old.assist)))))))
           or (e.side=v_old.side and
             ((v_old.card_type='second_yellow' and e.type='yellow') or (v_old.type='yellow' and e.card_type='second_yellow'))
             and (e.player_id=v_old.player_id or
                  (e.player_id is null and v_old.player_id is null and
                   nullif(lower(btrim(e.player)),'')=nullif(lower(btrim(v_old.player)),''))))
         ),false)
    into v_crosses_goal,v_lineup_conflict from crossed e;

  if v_lineup_change and exists (
    select 1 from public.match_tactical_swaps s where s.match_id=v_match_id and s.team_id=v_team
      and ((s.period,s.elapsed_seconds,s.created_at,s.id)<(v_old_period,v_old_elapsed,v_old.created_at,v_old.id))
        is distinct from ((s.period,s.elapsed_seconds,s.created_at,s.id)<(p_period,v_elapsed,v_old.created_at,v_old.id))
  ) then v_lineup_conflict := true; end if;
  if v_lineup_conflict then
    raise exception 'This correction would change the order of related bookings, lineup changes or attributed goals. Review their times first';
  end if;

  -- A known goal scorer/penalty taker must still have been on the pitch
  -- at the revised time if the team has a published starting lineup.
  if v_old.type in ('goal','miss') then
    v_player_team := case when v_old.type='goal' and v_old.goal_type='own_goal'
      then case when v_old.side='home' then v_match.away_id else v_match.home_id end else v_team end;
    if v_old.player_id is not null and exists (
      select 1 from public.match_lineups where match_id=v_match_id and team_id=v_player_team and role='starter'
    ) then
      v_on_field := public.match_lineup_membership(v_match_id,v_player_team,p_period,v_elapsed,v_old.created_at,v_old.id);
      if not coalesce((v_on_field->'on_field') ? v_old.player_id::text,false) then
        raise exception 'The recorded player was not on the field at the corrected time. Review the lineup events or player attribution';
      end if;
    end if;

    if v_old.type='goal' and nullif(btrim(v_old.assist),'') is not null then
      select array_agg(p.id) into v_assist_ids from public.players p
        join public.match_lineups ml on ml.player_id=p.id
        where ml.match_id=v_match_id and ml.team_id=v_team
          and lower(btrim(p.name))=lower(btrim(v_old.assist));
      if cardinality(v_assist_ids)=1 then
        v_on_field := public.match_lineup_membership(v_match_id,v_team,p_period,v_elapsed,v_old.created_at,v_old.id);
        if not coalesce((v_on_field->'on_field') ? v_assist_ids[1]::text,false) then
          raise exception 'The recorded assister was not on the field at the corrected time. Review the lineup events or assist';
        end if;
      end if;
    end if;
  end if;

  select count(*) filter(where type='goal' and side='home')::integer,
         count(*) filter(where type='goal' and side='away')::integer
    into v_home_goals,v_away_goals from public.events where match_id=v_match_id;
  v_score_complete := v_home_goals=coalesce(v_match.home_score,0) and v_away_goals=coalesce(v_match.away_score,0);
  if v_old.type='goal' and v_crosses_goal and not v_score_complete then
    raise exception 'This match has an incomplete goal history. The relative goal order cannot be changed safely';
  end if;

  update public.events set period=p_period, minute=p_display_minute,
    display_minute=p_display_minute, elapsed_seconds=v_elapsed
    where id=p_event_id returning * into v_new;

  -- Derive the intermediate scoreline from chronological recorded goals
  -- only when the complete goal history agrees with the stored result.
  if v_score_complete then
    with running as (
      select e.id,
        count(*) filter(where e.type='goal' and e.side='home') over (
          order by coalesce(e.period,1),coalesce(e.elapsed_seconds,coalesce(e.display_minute,e.minute,1)*60),e.created_at,e.id
        )::integer as hs,
        count(*) filter(where e.type='goal' and e.side='away') over (
          order by coalesce(e.period,1),coalesce(e.elapsed_seconds,coalesce(e.display_minute,e.minute,1)*60),e.created_at,e.id
        )::integer as aws
      from public.events e where e.match_id=v_match_id
    )
    update public.events e set home_score_after=running.hs,away_score_after=running.aws
      from running where e.id=running.id
        and (e.home_score_after is distinct from running.hs or e.away_score_after is distinct from running.aws);
  end if;

  insert into public.audit_logs(organization_id,match_id,actor_id,action,details)
    values(v_match.organization_id,v_match_id,auth.uid(),'match.event.time_revised',
      jsonb_build_object('event_id',p_event_id,'type',v_old.type,
        'before',jsonb_build_object('period',v_old.period,'minute',v_old.minute,'display_minute',v_old.display_minute,'elapsed_seconds',v_old.elapsed_seconds),
        'after',jsonb_build_object('period',v_new.period,'minute',v_new.minute,'display_minute',v_new.display_minute,'elapsed_seconds',v_new.elapsed_seconds)));
  return true;
end;
$$;

revoke all on function public.correct_match_event_time(uuid,integer,integer,integer,integer,integer,integer) from public,anon;
grant execute on function public.correct_match_event_time(uuid,integer,integer,integer,integer,integer,integer) to authenticated;

notify pgrst, 'reload schema';
commit;

select to_regprocedure('public.correct_match_event_time(uuid,integer,integer,integer,integer,integer,integer)') is not null
  as event_time_correction_ready;
