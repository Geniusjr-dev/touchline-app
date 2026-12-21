-- Additive upgrade to migration 029. No existing match rows are overwritten.
-- The stored ft state stops/locks playing time; unsettled tied knockout matches
-- are presented as awaiting penalties/live until final penalty totals exist.
begin;

create or replace function public.record_shootout_action_v2(
  p_match_id uuid, p_action text, p_first_side text, p_expected jsonb, p_taker text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $shootout$
declare
  game public.matches%rowtype;
  state jsonb;
  kicks jsonb;
  takers jsonb;
  taker text := nullif(btrim(p_taker), '');
  first_side text;
  n integer;
  first_taken integer;
  second_taken integer;
  first_score integer;
  second_score integer;
  decisive boolean;
begin
  if not coalesce(public.can_score_match(p_match_id), false) then
    raise exception 'You are not authorised to score this match.';
  end if;

  if taker is not null and char_length(taker) > 100 then
    raise exception 'Penalty taker name is too long.';
  end if;

  select * into game from public.matches where id = p_match_id for update;
  if not found or game.status <> 'ft' or game.home_score is null
    or game.home_score is distinct from game.away_score
    or game.home_id is null or game.away_id is null or game.home_id = game.away_id
    or coalesce(game.group_number, 0) > 0
    or not exists (
      select 1 from public.competitions c where c.id = game.competition_id
        and c.competition_type = 'tournament'
    )
    or coalesce(game.match_round, '') !~* '\m(quarter[ -]?finals?|semi[ -]?finals?|finals?|round of [0-9]+|last [0-9]+|play[ -]?offs?|knock[ -]?out|third[ -]place|3rd[ -]place|bronze)\M'
  then
    raise exception 'A shootout requires a tied knockout match whose playing time has ended.';
  end if;

  if game.live_shootout is distinct from p_expected then
    raise exception 'The shootout changed. Reload before recording another kick.';
  end if;
  if game.home_penalties is not null or game.away_penalties is not null then
    raise exception 'A final shootout result has already been saved.';
  end if;

  if p_action = 'start' then
    if game.live_shootout is not null or p_first_side is null or p_first_side not in ('home', 'away') then
      raise exception 'Choose the team taking the first kick.';
    end if;
    state := jsonb_build_object('firstSide', p_first_side, 'kicks', '[]'::jsonb, 'takers', '[]'::jsonb);
  else
    state := game.live_shootout;
    if state is null or coalesce((state->>'complete')::boolean, false) then
      raise exception 'There is no active shootout.';
    end if;
  end if;

  kicks := state->'kicks';
  first_side := state->>'firstSide';
  n := jsonb_array_length(kicks);
  -- Existing rows contain only boolean kicks. Pad old, unknown takers with null.
  select coalesce(jsonb_agg(coalesce(state->'takers'->i, 'null'::jsonb) order by i), '[]'::jsonb)
    into takers from generate_series(0, n - 1) as seq(i);
  state := jsonb_set(state, '{takers}', takers, true);
  first_taken := (n + 1) / 2;
  second_taken := n / 2;
  select count(*) filter (where ordinality % 2 = 1 and kick = 'true'::jsonb),
         count(*) filter (where ordinality % 2 = 0 and kick = 'true'::jsonb)
  into first_score, second_score
  from jsonb_array_elements(kicks) with ordinality as e(kick, ordinality);

  decisive := case when n <= 10 then
    first_score > second_score + 5 - second_taken
    or second_score > first_score + 5 - first_taken
  else n % 2 = 0 and first_score <> second_score end;

  case p_action
    when 'start' then null;
    when 'goal', 'miss' then
      if decisive then raise exception 'Confirm the result or undo the last kick.'; end if;
      if n >= 198 then raise exception 'The shootout has reached the match score limit.'; end if;
      state := jsonb_set(state, '{kicks}', kicks || jsonb_build_array(p_action = 'goal'));
      state := jsonb_set(state, '{takers}', takers || jsonb_build_array(taker));
    when 'cancel' then
      if n <> 0 then raise exception 'Undo the recorded kicks first.'; end if;
      update public.matches set live_shootout = null where id = p_match_id;
      return null;
    when 'undo' then
      if n = 0 then raise exception 'There is no kick to undo.'; end if;
      state := jsonb_set(state, '{kicks}', kicks - (n - 1));
      state := jsonb_set(state, '{takers}', takers - (n - 1));
    when 'finish' then
      if not decisive then raise exception 'The shootout has no winner yet.'; end if;
      state := state || '{"complete":true}'::jsonb;
    else raise exception 'Invalid shootout action.';
  end case;

  state := state || jsonb_build_object('revision', gen_random_uuid());
  if p_action = 'finish' then
    update public.matches set live_shootout = state,
      home_penalties = case when first_side = 'home' then first_score else second_score end,
      away_penalties = case when first_side = 'away' then first_score else second_score end
    where id = p_match_id;
  else
    update public.matches set live_shootout = state where id = p_match_id;
  end if;
  return state;
end;
$shootout$;


-- Keep the original RPC callable by previous app versions and keep names aligned
-- when older clients record or undo a kick.
create or replace function public.record_shootout_action(
  p_match_id uuid, p_action text, p_first_side text, p_expected jsonb
)
returns jsonb
language sql
security definer
set search_path = ''
as $wrapper$
  select public.record_shootout_action_v2(p_match_id, p_action, p_first_side, p_expected, null::text);
$wrapper$;

revoke all on function public.record_shootout_action_v2(uuid,text,text,jsonb,text) from public, anon;
grant execute on function public.record_shootout_action_v2(uuid,text,text,jsonb,text) to authenticated;
revoke all on function public.record_shootout_action(uuid,text,text,jsonb) from public, anon;
grant execute on function public.record_shootout_action(uuid,text,text,jsonb) to authenticated;

-- Tournament matches use no new extra time. Knockout draws go to penalties. Do not alter past matches
-- or stop an extra-time period that had already begun before this update.
create or replace function public.prevent_new_knockout_extra_time()
returns trigger
language plpgsql
security definer
set search_path = ''
as $guard$
begin
  if new.status in ('et_live', 'et_ht') and old.status not in ('et_live','et_ht')
    and exists (select 1 from public.competitions c
                where c.id = new.competition_id and c.competition_type = 'tournament')
  then
    raise exception 'Tournament matches do not start extra time. Tied knockout games go directly to penalties.';
  end if;
  return new;
end;
$guard$;

revoke all on function public.prevent_new_knockout_extra_time() from public, anon, authenticated;
drop trigger if exists touchline_direct_penalty_knockout on public.matches;
create trigger touchline_direct_penalty_knockout
before update of status on public.matches
for each row execute function public.prevent_new_knockout_extra_time();

notify pgrst, 'reload schema';
commit;

select to_regprocedure('public.record_shootout_action_v2(uuid,text,text,jsonb,text)') is not null as penalty_rpc_ready,
       exists (select 1 from pg_trigger where tgrelid = 'public.matches'::regclass and tgname = 'touchline_direct_penalty_knockout' and tgenabled <> 'D' and not tgisinternal) as no_extra_time_guard_ready;
