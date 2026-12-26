-- Revise or reverse a disciplinary event without reopening or rescoring a match.
-- Requires the existing professional-event, attribution and lineup migrations.
begin;

create or replace function public.correct_match_card(
  p_event_id uuid,
  p_action text,
  p_side text default null,
  p_card_type text default null,
  p_recipient_type text default null,
  p_player_id uuid default null,
  p_card_reason text default null,
  p_player_name text default null,
  p_player_number integer default null
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_match_id uuid;
  v_match public.matches%rowtype;
  v_old public.events%rowtype;
  v_new public.events%rowtype;
  v_team_id uuid;
  v_player_id uuid := p_player_id;
  v_name text;
  v_type text;
  v_reason text := nullif(nullif(btrim(p_card_reason), ''), 'none');
  v_prefix text;
  v_quick boolean;
  v_old_yellow integer;
  v_old_red integer;
  v_new_yellow integer := 0;
  v_new_red integer := 0;
begin
  if p_action is null or p_action not in ('revise', 'reverse') then
    raise exception 'Choose a valid card correction';
  end if;

  select match_id into v_match_id from public.events
    where id=p_event_id and type in ('yellow','red');
  if not found or not coalesce(public.can_score_match(v_match_id),false) then
    raise exception 'Card not found or you are not authorised to score this match';
  end if;

  select * into v_match from public.matches where id=v_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  select * into v_old from public.events
    where id=p_event_id and match_id=v_match_id and type in ('yellow','red') for update;
  if not found then raise exception 'This card no longer exists'; end if;

  if v_match.status='ft' then
    if not coalesce(public.is_org_admin(v_match.organization_id),false) then
      raise exception 'Only an administrator can correct cards after full time';
    end if;
  elsif v_match.status not in ('live','ht','et_live','et_ht') then
    raise exception 'Cards cannot be corrected for this match status';
  end if;

  v_old_yellow := case when v_old.type='yellow' or v_old.card_type='second_yellow' then 1 else 0 end;
  v_old_red := case when v_old.type='red' then 1 else 0 end;

  if p_action='revise' then
    if p_side is null or p_side not in ('home','away') then raise exception 'Select the correct team'; end if;
    if p_card_type is null or p_card_type not in ('yellow','straight_red','second_yellow') then
      raise exception 'Select a valid card type';
    end if;
    if p_recipient_type is null or p_recipient_type not in ('player','team_official') then
      raise exception 'Select a valid card recipient';
    end if;
    v_type := case when p_card_type='yellow' then 'yellow' else 'red' end;
    v_team_id := case when p_side='home' then v_match.home_id else v_match.away_id end;
    if v_team_id is null then raise exception 'The selected team is not assigned'; end if;

    if p_card_type='second_yellow' then v_reason := null; end if;
    if v_reason is not null and v_reason not in (
      'foul','reckless_challenge','dissent','time_wasting','simulation',
      'persistent_fouling','handball','stopping_promising_attack','delaying_restart',
      'excessive_celebration','violent_conduct','serious_foul_play',
      'denial_obvious_goal_scoring_opportunity','spitting_or_biting',
      'offensive_insulting_abusive_language','aggressive_behavior','protest'
    ) then raise exception 'Unsupported card reason'; end if;

    if p_recipient_type='team_official' then
      if v_player_id is not null or nullif(btrim(p_player_name),'') is not null then
        raise exception 'A team official card cannot be credited to a player';
      end if;
    else
      select coalesce(c.allow_event_players,false) and not exists(
        select 1 from public.match_lineups ml where ml.match_id=v_match.id and ml.team_id=v_team_id
      ) into v_quick from public.competitions c where c.id=v_match.competition_id;

      if nullif(btrim(p_player_name),'') is not null then
        if v_player_id is not null then raise exception 'Select a player or enter a new name, not both'; end if;
        v_player_id := public.resolve_event_player(v_match.id,v_team_id,p_player_name,p_player_number);
      end if;
      if v_player_id is not null then
        select p.name into v_name from public.players p where p.id=v_player_id and p.team_id=v_team_id;
        if not found then raise exception 'Player is not registered with the selected team'; end if;
        -- Players on the bench and substituted players can also receive cards.
        if not coalesce(v_quick,false)
          and exists(select 1 from public.players p where p.id=v_player_id and p.event_registered)
          and not exists(select 1 from public.match_lineups ml where ml.match_id=v_match.id and ml.team_id=v_team_id and ml.player_id=v_player_id) then
          raise exception 'Confirm this player in the squad before assigning the card';
        end if;
      end if;
    end if;

    v_new_yellow := case when p_card_type in ('yellow','second_yellow') then 1 else 0 end;
    v_new_red := case when v_type='red' then 1 else 0 end;
    v_prefix := case
      when p_card_type='second_yellow' then 'red_second_yellow'
      when p_recipient_type='team_official' then v_type || '_official'
      when v_reason is not null then v_type || '_reason'
      else v_type || '_general'
    end;

    update public.events set
      type=v_type, side=p_side, card_type=p_card_type, card_reason=v_reason,
      recipient_type=p_recipient_type, player_id=v_player_id, player=v_name,
      commentary_variant_key=case
        when left(v_old.commentary_variant_key,length(v_prefix)+1)=v_prefix || '_' then v_old.commentary_variant_key
        else public.next_commentary_variant(v_match_id,v_prefix,4)
      end,
      attributed_at=clock_timestamp(), attributed_by=auth.uid()
      where id=p_event_id returning * into v_new;
  else
    delete from public.events where id=p_event_id;
  end if;

  -- Apply only the disciplinary contribution of this automatically counted event.
  -- The score, accumulated goal snapshots and all other statistics stay untouched.
  if v_old.automatic_stats_applied and (
    p_action='reverse' or v_old.side is distinct from p_side
    or v_old_yellow<>v_new_yellow or v_old_red<>v_new_red
  ) then
    update public.match_statistics set
      home_yellow_cards=greatest(0,home_yellow_cards
        - case when v_old.side='home' then v_old_yellow else 0 end
        + case when p_side='home' then v_new_yellow else 0 end),
      away_yellow_cards=greatest(0,away_yellow_cards
        - case when v_old.side='away' then v_old_yellow else 0 end
        + case when p_side='away' then v_new_yellow else 0 end),
      home_red_cards=greatest(0,home_red_cards
        - case when v_old.side='home' then v_old_red else 0 end
        + case when p_side='home' then v_new_red else 0 end),
      away_red_cards=greatest(0,away_red_cards
        - case when v_old.side='away' then v_old_red else 0 end
        + case when p_side='away' then v_new_red else 0 end),
      updated_by=auth.uid(),updated_at=clock_timestamp()
      where match_id=v_match_id;
  end if;

  insert into public.audit_logs(organization_id,match_id,actor_id,action,details)
  values(v_match.organization_id,v_match_id,auth.uid(),
    case when p_action='reverse' then 'match.card.reversed' else 'match.card.revised' end,
    jsonb_build_object('event_id',p_event_id,'before',to_jsonb(v_old),
      'after',case when p_action='reverse' then null::jsonb else to_jsonb(v_new) end));
  return true;
end;
$$;

revoke all on function public.correct_match_card(uuid,text,text,text,text,uuid,text,text,integer) from public, anon;
grant execute on function public.correct_match_card(uuid,text,text,text,text,uuid,text,text,integer) to authenticated;
commit;
