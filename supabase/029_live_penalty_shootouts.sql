begin;

alter table public.matches add column if not exists live_shootout jsonb;
alter table public.matches add column if not exists home_penalties smallint;
alter table public.matches add column if not exists away_penalties smallint;

create or replace function public.record_shootout_action(
  p_match_id uuid, p_action text, p_first_side text, p_expected jsonb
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

  select * into game from public.matches where id = p_match_id for update;
  if not found or game.status <> 'ft' or game.home_score is null
    or game.home_score is distinct from game.away_score
    or game.home_id is null or game.away_id is null or game.home_id = game.away_id
    or not exists (
      select 1 from public.competitions c where c.id = game.competition_id
        and c.competition_type = 'tournament'
    )
    or coalesce(game.match_round, '') !~* '\m(quarter[ -]?finals?|semi[ -]?finals?|finals?|round of [0-9]+|last [0-9]+|play[ -]?offs?|knock[ -]?out|third[ -]place|3rd[ -]place|bronze)\M'
  then
    raise exception 'A shootout requires a tied knockout match marked full time.';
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
    state := jsonb_build_object('firstSide', p_first_side, 'kicks', '[]'::jsonb);
  else
    state := game.live_shootout;
    if state is null or coalesce((state->>'complete')::boolean, false) then
      raise exception 'There is no active shootout.';
    end if;
  end if;

  kicks := state->'kicks';
  first_side := state->>'firstSide';
  n := jsonb_array_length(kicks);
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
    when 'cancel' then
      if n <> 0 then raise exception 'Undo the recorded kicks first.'; end if;
      update public.matches set live_shootout = null where id = p_match_id;
      return null;
    when 'undo' then
      if n = 0 then raise exception 'There is no kick to undo.'; end if;
      state := jsonb_set(state, '{kicks}', kicks - (n - 1));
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

revoke all on function public.record_shootout_action(uuid, text, text, jsonb) from public, anon;
grant execute on function public.record_shootout_action(uuid, text, text, jsonb) to authenticated;

commit;
