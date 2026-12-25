-- Match-specific captains. Starting captain is historical; the live armband
-- can be transferred without altering the starting XI, events or score.
begin;

alter table public.match_lineups
  add column if not exists is_starting_captain boolean not null default false
    check (not is_starting_captain or role = 'starter'),
  add column if not exists is_current_captain boolean not null default false;

create unique index if not exists match_lineups_one_starting_captain
  on public.match_lineups(match_id,team_id) where is_starting_captain;
create unique index if not exists match_lineups_one_current_captain
  on public.match_lineups(match_id,team_id) where is_current_captain;

-- Delegate permission, lock, eligibility, formation and number validation
-- to the existing numbered-lineup RPC. Both operations are one transaction.
create or replace function public.save_numbered_match_lineup_with_captain(
  p_match_id uuid,p_team_id uuid,p_formation text,p_starters uuid[],
  p_starter_slots integer[],p_substitutes uuid[],p_shirt_numbers integer[],
  p_captain_id uuid
)
returns void language plpgsql security definer set search_path=public as $$
begin
  if p_captain_id is not null and not coalesce(p_captain_id=any(p_starters),false) then
    raise exception 'The starting captain must be in the starting XI';
  end if;

  perform public.save_numbered_match_lineup(
    p_match_id,p_team_id,p_formation,p_starters,p_starter_slots,p_substitutes,p_shirt_numbers
  );

  if p_captain_id is not null then
    update public.match_lineups
      set is_starting_captain=true,is_current_captain=true
      where match_id=p_match_id and team_id=p_team_id
        and player_id=p_captain_id and role='starter';
    if not found then raise exception 'The starting captain was not saved'; end if;
  end if;
end;
$$;
revoke all on function public.save_numbered_match_lineup_with_captain(uuid,uuid,text,uuid[],integer[],uuid[],integer[],uuid) from public, anon;
grant execute on function public.save_numbered_match_lineup_with_captain(uuid,uuid,text,uuid[],integer[],uuid[],integer[],uuid) to authenticated;

-- Live changes are available only to authorised scorers, and only while
-- the match is live or at a break. Reuse the exact substitution/red-card
-- eligibility calculation used by tactical swaps.
create or replace function public.set_live_match_captain(
  p_match_id uuid,p_team_id uuid,p_player_id uuid
)
returns void language plpgsql security definer set search_path=public as $$
declare
  v_match public.matches%rowtype;
  v_state jsonb;
begin
  if not coalesce(public.can_score_match(p_match_id),false) then
    raise exception 'Not authorised to score this match';
  end if;
  select * into v_match from public.matches where id=p_match_id for update;
  if not found or v_match.locked_at is not null
    or v_match.status not in ('live','ht','et_live','et_ht')
    or v_match.operation_mode='retrospective' then
    raise exception 'Captain changes require a live match';
  end if;
  if p_team_id is null or (p_team_id is distinct from v_match.home_id and p_team_id is distinct from v_match.away_id) then
    raise exception 'The selected team is not playing in this match';
  end if;
  v_state:=public.match_lineup_membership(p_match_id,p_team_id);
  if p_player_id is null or not coalesce((v_state->'on_field') ? p_player_id::text,false) then
    raise exception 'The captain must currently be on the pitch';
  end if;

  -- Never change the original captain flag. Clear first to satisfy the
  -- one-captain index, then set the new armband within this transaction.
  update public.match_lineups set is_current_captain=false
    where match_id=p_match_id and team_id=p_team_id and is_current_captain
      and player_id<>p_player_id;
  update public.match_lineups set is_current_captain=true
    where match_id=p_match_id and team_id=p_team_id and player_id=p_player_id;
  if not found then raise exception 'Player is not in the published match lineup'; end if;
end;
$$;
revoke all on function public.set_live_match_captain(uuid,uuid,uuid) from public, anon;
grant execute on function public.set_live_match_captain(uuid,uuid,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
