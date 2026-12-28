"use client";
import { isMatchInProgress, isMatchComplete, matchAwaitingPenalties, shootoutPhase } from "@/lib/shootout-phase.mjs";
import { competitionLabel, shortBowmarieName } from "@/lib/competition-name.mjs";
import { supabase } from "@/lib/supabase";
import { createCentreCache } from "@/lib/centre-cache.mjs";
import { displayedLineupCaptain, eligibleCaptainId, lineupNumberError } from "@/lib/match-lineup-management.mjs";
import { recordedPlayerMatches } from "@/lib/player-profile.mjs";
import { matchWinner, seasonFinal, shootoutScore } from "@/lib/tournament.mjs";
import { COMPETITIONS as SAMPLE_COMPS, TEAMS as SAMPLE_TEAMS, findMatch, detail as sampleDetail } from "@/lib/data";

// ---------- clock helpers ----------
export function elapsedSeconds(m, now = Date.now()) {
  if (!m) return 0;
  const legacyBase = m.clock_base == null ? null : m.clock_base * 60;
  const base = Number(m.clock_elapsed_seconds ?? m.clockElapsedSeconds ?? legacyBase ?? ((m.min || 0) * 60));
  const startedAt = m.clock_started_at ?? m.clockStartedAt;
  if ((m.status === "live" || m.status === "et_live") && startedAt) {
    const running = Math.max(0, Math.floor((now - new Date(startedAt).getTime()) / 1000));
    return base + running;
  }
  return base;
}

function matchDurationMinutes(m) {
  return Number(m?.matchDurationMinutes ?? m?.match_duration_minutes ?? m?.competition?.match_duration_minutes ?? 90);
}

function extraTimeMinutes(m) {
  return Number(m?.extraTimeMinutes ?? m?.extra_time_minutes ?? m?.competition?.extra_time_minutes ?? 30);
}

function periodEndMinute(m, period = Number(m?.current_period || 1)) {
  const duration = matchDurationMinutes(m);
  const extraTime = extraTimeMinutes(m);
  if (period === 1) return duration / 2;
  if (period === 2) return duration;
  if (period === 3) return duration + extraTime / 2;
  if (period === 4) return duration + extraTime;
  return null;
}

export function formatMatchClock(m, now = Date.now()) {
  const total = elapsedSeconds(m, now);
  const periodEnd = periodEndMinute(m);
  const periodEndSeconds = periodEnd == null ? null : periodEnd * 60;
  if (periodEndSeconds != null && total > periodEndSeconds) {
    const added = total - periodEndSeconds;
    return `${periodEnd}+${Math.floor(added / 60)}:${String(added % 60).padStart(2, "0")}`;
  }
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

export function liveMinute(m, now = Date.now()) {
  const total = elapsedSeconds(m, now);
  const periodEnd = periodEndMinute(m);
  const periodEndSeconds = periodEnd == null ? null : periodEnd * 60;
  if (periodEndSeconds != null && total > periodEndSeconds) {
    return `${periodEnd}+${Math.max(1, Math.ceil((total - periodEndSeconds) / 60))}`;
  }
  return Math.max(1, Math.ceil(total / 60));
}

export function announcedStoppageMinutes(m, period = Number(m?.current_period || 1)) {
  if (period === 1) return Number(m?.first_half_stoppage_minutes || 0);
  if (period === 2) return Number(m?.second_half_stoppage_minutes || 0);
  if (period === 3) return Number(m?.extra_time_first_half_stoppage_minutes || 0);
  if (period === 4) return Number(m?.extra_time_second_half_stoppage_minutes || 0);
  return 0;
}

const goals = (events, side) => (events || []).filter((e) => e.type === "goal" && e.side === side).length;

function isUnpublishedRetrospectiveMatch(match) {
  return match?.operation_mode === "retrospective" && match.status !== "ft";
}

function publicMatchRecord(match) {
  if (["cancelled", "postponed"].includes(match?.status)) {
    const abandoned = match.status === "cancelled" && match.decision_reason?.startsWith("Abandoned");
    return {
      ...match,
      home_score: abandoned ? match.home_score : null,
      away_score: abandoned ? match.away_score : null,
      clock_elapsed_seconds: 0,
      clock_base: 0,
      clock_started_at: null,
      current_period: 0,
      operation_mode: "live",
    };
  }
  if (!isUnpublishedRetrospectiveMatch(match)) return match;
  return {
    ...match,
    status: "scheduled",
    home_score: null,
    away_score: null,
    clock_elapsed_seconds: 0,
    clock_base: 0,
    clock_started_at: null,
    current_period: 0,
    operation_mode: "live",
  };
}

function publicMatchEvents(match, events = []) {
  return isUnpublishedRetrospectiveMatch(match) || ["awarded", "cancelled", "postponed"].includes(match?.status) ? [] : events;
}

export const EMPTY_MATCH_STATS = Object.freeze({
  home_possession: 50,
  away_possession: 50,
  home_total_shots: 0,
  away_total_shots: 0,
  home_shots_on_target: 0,
  away_shots_on_target: 0,
  home_corners: 0,
  away_corners: 0,
  home_fouls: 0,
  away_fouls: 0,
  home_offsides: 0,
  away_offsides: 0,
  home_yellow_cards: 0,
  away_yellow_cards: 0,
  home_red_cards: 0,
  away_red_cards: 0,
});

function normalizeMatchStats(stats) {
  const normalized = {};
  Object.entries(EMPTY_MATCH_STATS).forEach(([key, fallback]) => {
    const value = Number(stats?.[key]);
    normalized[key] = Number.isFinite(value) ? value : fallback;
  });
  return normalized;
}

function publicTeam(team) {
  const displayName = team.display_name?.trim() || null;
  return {
    id: team.id,
    name: displayName || team.name,
    fullName: team.name,
    displayName,
    short: team.short,
    color: team.color,
    country: team.country || "Ghana",
    logoUrl: team.logo_url || null,
    coach: team.coach_name ? {
      name: team.coach_name,
      country: team.coach_country || null,
      dateOfBirth: team.coach_date_of_birth || null,
      photoUrl: team.coach_photo_url || null,
    } : null,
  };
}

function shapeMatchLineups(rows = []) {
  const lineups = {};
  rows.forEach((row) => {
    if (!row.team_id || !row.player) return;
    const lineup = lineups[row.team_id] || {
      formation: row.formation || null,
      starters: [],
      substitutes: [],
      captainId: null,
      currentCaptainId: null,
    };
    if (!lineup.formation && row.formation) lineup.formation = row.formation;
    const player = {
      id: row.player.id,
      name: row.player.name,
      displayName: row.player.display_name?.trim() || null,
      number: row.shirt_number ?? null,
      position: row.player.position || null,
      country: row.player.country || null,
      photoUrl: row.player.photo_url || null,
      slotIndex: row.slot_index == null ? null : Number(row.slot_index),
    };
    if (row.role === "starter") lineup.starters.push(player);
    if (row.role === "starter" && row.is_starting_captain) lineup.captainId = player.id;
    if (row.is_current_captain) lineup.currentCaptainId = player.id;
    if (row.role === "substitute") lineup.substitutes.push(player);
    lineups[row.team_id] = lineup;
  });
  Object.values(lineups).forEach((lineup) => {
    lineup.starters.sort((left, right) => (left.slotIndex ?? 99) - (right.slotIndex ?? 99));
  });
  return lineups;
}

function matchLineupQuery(matchId) {
  return supabase
    .from("match_lineups")
    .select("*,player:player_id(id,name,display_name,number,position,country,photo_url)")
    .eq("match_id", matchId)
    .order("role")
    .order("sort_order");
}

function throwOnError(result) {
  if (result?.error) throw result.error;
  return result?.data;
}

function withOrganization(query, organizationId) {
  return organizationId ? query.eq("organization_id", organizationId) : query;
}

// ---------- public reads ----------
async function loadHome() {
  if (!supabase) return { competitions: SAMPLE_COMPS, teams: SAMPLE_TEAMS, sample: true };
  const [compResult, teamResult, matchResult, editionResult] = await Promise.all([
    supabase.from("competitions").select("*").order("created_at"),
    supabase.from("teams").select("*").order("name"),
    supabase.from("matches").select("*").order("match_date").order("kickoff").order("created_at"),
    supabase.from("tournament_editions").select("id,label,competition_id"),
  ]);
  const comps = throwOnError(compResult) || [];
  const teams = throwOnError(teamResult) || [];
  const matches = throwOnError(matchResult) || [];
  const editionRows = editionResult.error ? [] : editionResult.data || [];
  const teamsById = {};
  teams.forEach((t) => { teamsById[t.id] = publicTeam(t); });
  const competitions = comps.map((c) => ({
    id: c.id,
    name: competitionLabel(c.name, c.id),
    sub: c.sub,
    competitionType: c.competition_type,
    editionLabels: Object.fromEntries(editionRows.filter((edition) => edition.competition_id === c.id).map((edition) => [edition.id, edition.label])),
    flag: "🏆",
    country: c.country || "Ghana",
    logoUrl: c.logo_url || null,
    matches: matches.filter((m) => m.competition_id === c.id).map((m) => shapeMatch(m, [], c)),
  })).filter((c) => c.matches.length);
  const orphan = matches.filter((m) => !m.competition_id);
  if (orphan.length) competitions.push({
    id: "_none", name: "Other matches", sub: null, flag: "🌍",
    matches: orphan.map((m) => shapeMatch(m, [])),
  });
  return { competitions, teams: teamsById };
}

const homeCache = createCentreCache(loadHome, 15000, 1);
export const getHome = (options) => homeCache.read("home", options);
export const peekHome = (options) => homeCache.peek("home", options);

async function loadLeaguesHome() {
  if (!supabase) {
    const sampleLeagues = SAMPLE_COMPS
      .filter((competition) => !/friend(?:ly|lies)/i.test(competition.name || ""))
      .map((competition) => ({
        id: competition.id,
        name: competitionLabel(competition.name, competition.id),
        sub: competition.sub || null,
        country: "Ghana",
        logoUrl: null,
        themeColor: "#4B125F",
        competitionType: "league",
        teamCount: new Set(competition.matches.flatMap((match) => [match.home, match.away])).size,
        matchCount: competition.matches.length,
        completedCount: competition.matches.filter((match) => isMatchComplete(match)).length,
        liveCount: competition.matches.filter((match) => isMatchInProgress(match)).length,
      }));
    return { competitions: sampleLeagues, sample: true };
  }

  const [competitionResult, matchResult, membershipResult] = await Promise.all([
    supabase.from("competitions").select("*").in("competition_type", ["league", "tournament"]).order("name"),
    supabase.from("matches").select("id,competition_id,home_id,away_id,status,operation_mode,match_date,kickoff,match_round,home_score,away_score,home_penalties,away_penalties,live_shootout").order("match_date").order("kickoff"),
    supabase.from("competition_teams").select("competition_id,team_id"),
  ]);
  const competitions = throwOnError(competitionResult) || [];
  const matches = throwOnError(matchResult) || [];
  const memberships = membershipResult.error ? [] : membershipResult.data || [];

  return {
    competitions: competitions.map((competition) => {
      const competitionMatches = matches.filter((match) => match.competition_id === competition.id);
      const registeredTeamIds = memberships
        .filter((entry) => entry.competition_id === competition.id)
        .map((entry) => entry.team_id)
        .filter(Boolean);
      const fixtureTeamIds = competitionMatches.flatMap((match) => [match.home_id, match.away_id]).filter(Boolean);
      return {
        id: competition.id,
        name: competitionLabel(competition.name, competition.id),
        sub: competition.sub || null,
        country: competition.country || "Ghana",
        logoUrl: competition.logo_url || null,
        themeColor: competition.theme_color || "#4B125F",
        competitionType: competition.competition_type || "league",
        teamCount: new Set([...registeredTeamIds, ...fixtureTeamIds]).size,
        matchCount: competitionMatches.length,
        completedCount: competitionMatches.filter((match) => isMatchComplete(publicMatchRecord(match), competition.competition_type)).length,
        liveCount: competitionMatches.filter((match) => isMatchInProgress(publicMatchRecord(match), competition.competition_type)).length,
      };
    }),
  };
}

const leaguesHomeCache = createCentreCache(loadLeaguesHome, 15000, 1);
export const getLeaguesHome = (options) => leaguesHomeCache.read("leagues", options);
export const peekLeaguesHome = (options) => leaguesHomeCache.peek("leagues", options);

function shapeMatch(m, events, competition = null) {
  const match = publicMatchRecord(m);
  const visibleEvents = publicMatchEvents(m, events);
  return {
    id: match.id,
    home: match.home_id,
    away: match.away_id,
    competitionId: match.competition_id,
    organizationId: match.organization_id,
    status: match.status,
    hs: match.home_score ?? goals(visibleEvents, "home"),
    as: match.away_score ?? goals(visibleEvents, "away"),
    liveShootout: match.status === "ft" ? match.live_shootout || null : null,
    shootout: shootoutScore({ ...match, hs: match.home_score, as: match.away_score }),
    date: match.match_date || null,
    time: match.kickoff,
    clock_elapsed_seconds: match.clock_elapsed_seconds ?? (match.clock_base || 0) * 60,
    clock_started_at: match.clock_started_at,
    current_period: match.current_period || 0,
    operationMode: match.operation_mode || "live",
    competitionType: competition?.competition_type || (/friend(?:ly|lies)/i.test(competition?.name || "") ? "friendly" : "tournament"),
    matchDurationMinutes: competition?.match_duration_minutes || 90,
    extraTimeMinutes: competition?.extra_time_minutes || 30,
    groupNumber: match.group_number || null,
    editionId: match.edition_id || null,
    competitionLogoUrl: competition?.logo_url || null,
    compName: competitionLabel(competition?.name, match.competition_id) || "Match",
    competitionSub: competition?.sub || null,
    round: match.match_round || null,
    venueName: match.venue_name || null,
    venueLocation: match.venue_location || null,
    venueCapacity: match.venue_capacity || null,
    venueSurface: match.venue_surface || null,
    weather: match.weather || null,
    refereeName: match.referee_name || null,
    homeKitColor: match.home_kit_color || null,
    awayKitColor: match.away_kit_color || null,
    first_half_stoppage_minutes: match.first_half_stoppage_minutes || 0,
    second_half_stoppage_minutes: match.second_half_stoppage_minutes || 0,
    extra_time_first_half_stoppage_minutes: match.extra_time_first_half_stoppage_minutes || 0,
    extra_time_second_half_stoppage_minutes: match.extra_time_second_half_stoppage_minutes || 0,
    locked_at: match.locked_at,
    reopened_at: match.reopened_at,
    awardedSide: match.awarded_side || null,
    decisionReason: match.decision_reason || null,
    abandoned: match.status === "cancelled" && Boolean(match.decision_reason?.startsWith("Abandoned")),
  };
}

async function loadMatch(id) {
  if (!supabase) {
    const m = findMatch(id);
    return { match: m, teams: SAMPLE_TEAMS, detail: sampleDetail(id), sample: true };
  }
  const m = throwOnError(await supabase.from("matches").select("*").eq("id", id).maybeSingle());
  if (!m) return { match: null };
  const teamIds = [m.home_id, m.away_id].filter(Boolean);
  const noRows = { data: [], error: null };
  const h2hQuery = teamIds.length === 2 ? supabase
    .from("matches")
    .select("id,home_id,away_id,status,home_score,away_score,match_date,kickoff,competition_id,match_round,home_penalties,away_penalties,live_shootout,competition:competition_id(competition_type)")
    .in("status", ["ft", "awarded"])
    .neq("id", id)
    .or(`and(home_id.eq.${m.home_id},away_id.eq.${m.away_id}),and(home_id.eq.${m.away_id},away_id.eq.${m.home_id})`)
    .order("match_date", { ascending: false })
    .order("kickoff", { ascending: false })
    .limit(20) : noRows;
  const [teamResult, eventResult, compResult, statsResult, lineupResult, h2hResult] = await Promise.all([
    teamIds.length ? supabase.from("teams").select("*").in("id", teamIds) : noRows,
    supabase.from("events").select("*").eq("match_id", id).order("period").order("elapsed_seconds").order("created_at"),
    m.competition_id ? supabase.from("competitions").select("*").eq("id", m.competition_id).maybeSingle() : Promise.resolve({ data: null, error: null }),
    supabase.from("match_statistics").select("*").eq("match_id", id).maybeSingle(),
    matchLineupQuery(id),
    h2hQuery,
  ]);
  const teams = throwOnError(teamResult) || [];
  const events = throwOnError(eventResult) || [];
  const visibleEvents = publicMatchEvents(m, events);
  const competition = throwOnError(compResult) || null;
  const stats = isUnpublishedRetrospectiveMatch(m)
    ? normalizeMatchStats(null)
    : normalizeMatchStats(throwOnError(statsResult));
  const lineups = shapeMatchLineups(throwOnError(lineupResult) || []);
  for (const [teamId, lineup] of Object.entries(lineups)) {
    const side = teamId === m.home_id ? "home" : "away";
    lineup.displayCaptainId = displayedLineupCaptain(lineup, visibleEvents, side, m.status);
  }
  const pairedTeamIds = new Set([m.home_id, m.away_id]);
  const h2h = (h2hResult.error ? [] : h2hResult.data || [])
    .filter((meeting) => (
      isMatchComplete(meeting) && pairedTeamIds.has(meeting.home_id)
      && pairedTeamIds.has(meeting.away_id)
      && meeting.home_id !== meeting.away_id
    ))
    .slice(0, 20)
    .map((meeting) => ({
      id: meeting.id,
      homeId: meeting.home_id,
      awayId: meeting.away_id,
      shootout: shootoutPhase(meeting) === "complete",
      homeScore: Number(meeting.home_score) || 0,
      awayScore: Number(meeting.away_score) || 0,
      date: meeting.match_date || null,
      time: meeting.kickoff || null,
      competitionName: meeting.competition_id === m.competition_id
        ? (competitionLabel(competition?.name, meeting.competition_id) || "Match")
        : "Match",
    }));
  const teamsById = {};
  teams.forEach((t) => { teamsById[t.id] = publicTeam(t); });
  const shaped = shapeMatch(m, visibleEvents, competition);

  shaped.matchDurationMinutes = competition?.match_duration_minutes || 90;
  shaped.extraTimeMinutes = competition?.extra_time_minutes || 30;
  const evs = visibleEvents.map((e) => {
    const fallbackScore = runningScoreAt(visibleEvents, e);
    const displayMinute = e.display_minute ?? e.minute ?? Math.max(1, Math.ceil((e.elapsed_seconds || 0) / 60));
    const eventPeriodEnd = periodEndMinute({
      current_period: e.period || 1,
      matchDurationMinutes: shaped.matchDurationMinutes,
      extraTimeMinutes: shaped.extraTimeMinutes,
    });
    const minuteLabel = eventPeriodEnd != null && displayMinute > eventPeriodEnd
      ? `${eventPeriodEnd}+${displayMinute - eventPeriodEnd}'`
      : `${displayMinute}'`;
    return {
      id: e.id,
      m: Number(e.period || 1) * 100000 + Number(e.elapsed_seconds ?? displayMinute * 60),
      min: minuteLabel,
      displayMinute,
      elapsedSeconds: e.elapsed_seconds ?? displayMinute * 60,
      period: e.period || 1,
      type: e.type,
      side: e.side,
      player: e.player,
      playerId: e.player_id,
      assist: e.assist,
      substitutionOutPlayerId: e.substitution_out_player_id || null,
      goalType: e.type === "goal"
        ? (e.goal_type === "direct_goal" ? "normal_goal" : e.goal_type || "normal_goal")
        : null,
      cardType: e.card_type || (e.type === "yellow" ? "yellow" : e.type === "red" ? "straight_red" : null),
      cardReason: e.card_reason || null,
      recipientType: e.recipient_type || (["yellow", "red"].includes(e.type) ? "player" : null),
      commentaryVariantKey: e.commentary_variant_key || null,
      score: e.type === "goal" ? `${e.home_score_after ?? fallbackScore.home} - ${e.away_score_after ?? fallbackScore.away}` : undefined,
      scored: e.type === "goal" ? e.side : undefined,
    };
  });
  return { match: shaped, teams: teamsById, detail: { events: evs, table: [], stats, lineups, h2h } };
}

const matchCache = createCentreCache(loadMatch, 15000, 32);
export const getMatch = (id, options) => matchCache.read(id, options);
export const peekMatch = (id, options) => matchCache.peek(id, options);

export function matchHasStandings(match) {
  if (!match || match.competitionType === "friendly") return false;
  if (match.competitionType !== "tournament") return true;
  const round = String(match.round || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  const knockout = /\b(?:knock\s*out|play\s*offs?|quarter\s*finals?|semi\s*finals?|finals?|round\s+of\s+\d+|last\s+\d+|third\s*place|3rd\s*place|bronze)\b/.test(round);
  return !knockout && (Number(match.groupNumber) > 0 || /\bgroup\b/.test(round));
}

export async function getMatchTable(match) {
  if (!supabase || !match?.competitionId || !matchHasStandings(match)) return [];
  return buildCompetitionTable(match.competitionId, match.groupNumber, match.home, match.editionId);
}

function normalizedPersonName(value) {
  return String(value || "").trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

function playerPositionGroup(position) {
  const value = String(position || "").toLocaleLowerCase();
  if (/goal|keeper|\bgk\b/.test(value)) return "goalkeeper";
  if (/def|back/.test(value)) return "defender";
  if (/mid/.test(value)) return "midfielder";
  if (/forward|striker|wing|attack/.test(value)) return "forward";
  return "unspecified";
}

function buildPlayerLookups(players) {
  const byId = new Map(players.map((player) => [player.id, player]));
  const byTeamAndName = new Map();
  players.forEach((player) => {
    [player.name, player.display_name].filter(Boolean).forEach((name) => {
      const key = `${player.team_id}:${normalizedPersonName(name)}`;
      if (!byTeamAndName.has(key)) byTeamAndName.set(key, player);
      else if (byTeamAndName.get(key)?.id !== player.id) byTeamAndName.set(key, null);
    });
  });
  return { byId, byTeamAndName };
}

function playerForEvent(event, matchesById, lookups, field = "player") {
  if (field === "player" && event.player_id) return lookups.byId.get(event.player_id) || null;
  const match = matchesById.get(event.match_id);
  if (!match) return null;
  if (field === "assist" && event.assist_player_id) return lookups.byId.get(event.assist_player_id) || null;
  const ownGoal = field === "player" && event.type === "goal" && event.goal_type === "own_goal";
  const teamId = (event.side === "home") !== ownGoal ? match.home_id : match.away_id;
  return lookups.byTeamAndName.get(`${teamId}:${normalizedPersonName(event[field])}`) || null;
}

function buildCompetitionPlayerStats(players, matches, events, lineups, teamsById, competitionType) {
  const startedStatuses = new Set(["live", "ht", "et_live", "et_ht", "ft"]);
  const startedMatches = matches.filter((match) => startedStatuses.has(match.status));
  const startedIds = new Set(startedMatches.map((match) => match.id));
  const completedMatches = matches.filter((match) => match.status === "ft" && isMatchComplete(match, competitionType));
  const matchesById = new Map(matches.map((match) => [match.id, match]));
  const lookups = buildPlayerLookups(players);
  const stats = new Map(players.map((player) => [player.id, {
    id: player.id,
    teamId: player.team_id,
    name: player.event_registered ? player.name : player.display_name?.trim() || player.name,
    fullName: player.name,
    position: player.position || null,
    positionGroup: playerPositionGroup(player.position),
    photoUrl: player.photo_url || null,
    team: teamsById[player.team_id] || null,
    appearances: new Set(),
    goals: 0,
    penaltyGoals: 0,
    assists: 0,
    yellowCards: 0,
    redCards: 0,
    cleanSheets: 0,
  }]));

  lineups.forEach((lineup) => {
    if (startedIds.has(lineup.match_id) && lineup.role === "starter") stats.get(lineup.player_id)?.appearances.add(lineup.match_id);
  });
  events.filter((event) => startedIds.has(event.match_id)).forEach((event) => {
    const player = playerForEvent(event, matchesById, lookups);
    if (player && event.recipient_type !== "team_official") {
      const record = stats.get(player.id);
      // A card to a substitute does not prove an appearance.
      if (["goal", "sub", "miss"].includes(event.type)) record.appearances.add(event.match_id);
      if (event.type === "goal" && event.goal_type !== "own_goal") {
        record.goals += 1;
        if (event.goal_type === "penalty") record.penaltyGoals += 1;
      }
      if (event.type === "yellow") record.yellowCards += 1;
      if (event.type === "red") record.redCards += 1;
    }
    if (event.type === "goal" && event.goal_type !== "own_goal" && (event.assist || event.assist_player_id)) {
      const assistingPlayer = playerForEvent(event, matchesById, lookups, "assist");
      if (assistingPlayer) {
        stats.get(assistingPlayer.id).assists += 1;
        stats.get(assistingPlayer.id).appearances.add(event.match_id);
      }
    }
  });

  completedMatches.forEach((match) => {
    const cleanSheetTeamIds = [];
    if ((Number(match.away_score) || 0) === 0) cleanSheetTeamIds.push(match.home_id);
    if ((Number(match.home_score) || 0) === 0) cleanSheetTeamIds.push(match.away_id);
    cleanSheetTeamIds.forEach((teamId) => {
      lineups
        .filter((lineup) => lineup.match_id === match.id && lineup.team_id === teamId && lineup.role === "starter")
        .forEach((lineup) => {
          const record = stats.get(lineup.player_id);
          if (record?.positionGroup === "goalkeeper") record.cleanSheets += 1;
        });
    });
  });

  return [...stats.values()].map((record) => ({ ...record, appearances: record.appearances.size }));
}

function buildCompetitionTeamStats(teamsById, matches, events, statistics, competitionType) {
  const resultStatuses = new Set(["live", "ht", "et_live", "et_ht", "ft", "awarded"]);
  const eventStatuses = new Set(["live", "ht", "et_live", "et_ht", "ft"]);
  const startedMatches = matches.filter((match) => resultStatuses.has(match.status));
  const matchesById = new Map(matches.map((match) => [match.id, match]));
  const records = new Map(Object.values(teamsById).map((team) => [team.id, {
    id: team.id,
    name: team.name,
    short: team.short,
    color: team.color,
    logoUrl: team.logoUrl,
    played: 0,
    goals: 0,
    conceded: 0,
    cleanSheets: 0,
    penaltyGoals: 0,
    setPieceGoals: 0,
    yellowCards: 0,
    redCards: 0,
    possession: 0,
    shots: 0,
    shotsOnTarget: 0,
    corners: 0,
    fouls: 0,
    statMatches: 0,
  }]));

  startedMatches.forEach((match) => {
    const home = records.get(match.home_id);
    const away = records.get(match.away_id);
    if (!home || !away) return;
    const homeScore = Number(match.home_score) || 0;
    const awayScore = Number(match.away_score) || 0;
    home.played += 1;
    away.played += 1;
    home.goals += homeScore;
    home.conceded += awayScore;
    away.goals += awayScore;
    away.conceded += homeScore;
    if (isMatchComplete(match, competitionType) && awayScore === 0) home.cleanSheets += 1;
    if (isMatchComplete(match, competitionType) && homeScore === 0) away.cleanSheets += 1;
  });

  events.forEach((event) => {
    const match = matchesById.get(event.match_id);
    if (!match || !eventStatuses.has(match.status)) return;
    const teamId = event.side === "home" ? match.home_id : match.away_id;
    const record = records.get(teamId);
    if (!record) return;
    if (event.type === "goal" && event.goal_type === "penalty") record.penaltyGoals += 1;
    if (event.type === "goal" && ["penalty", "free_kick"].includes(event.goal_type)) record.setPieceGoals += 1;
    if (event.type === "yellow") record.yellowCards += 1;
    if (event.type === "red") record.redCards += 1;
  });

  statistics.forEach((statistic) => {
    const match = matchesById.get(statistic.match_id);
    if (!match || !eventStatuses.has(match.status) || !statistic.manual_entry) return;
    [[match.home_id, "home"], [match.away_id, "away"]].forEach(([teamId, prefix]) => {
      const record = records.get(teamId);
      if (!record) return;
      record.statMatches += 1;
      record.possession += Number(statistic[`${prefix}_possession`]) || 0;
      record.shots += Number(statistic[`${prefix}_total_shots`]) || 0;
      record.shotsOnTarget += Number(statistic[`${prefix}_shots_on_target`]) || 0;
      record.corners += Number(statistic[`${prefix}_corners`]) || 0;
      record.fouls += Number(statistic[`${prefix}_fouls`]) || 0;
    });
  });

  return [...records.values()].map((record) => {
    const played = record.played || 0;
    const statMatches = record.statMatches || 0;
    return {
      ...record,
      goalsPerMatch: played ? Number((record.goals / played).toFixed(2)) : 0,
      concededPerMatch: played ? Number((record.conceded / played).toFixed(2)) : 0,
      averagePossession: statMatches ? Number((record.possession / statMatches).toFixed(1)) : 0,
      shotsPerMatch: statMatches ? Number((record.shots / statMatches).toFixed(1)) : 0,
      shotsOnTargetPerMatch: statMatches ? Number((record.shotsOnTarget / statMatches).toFixed(1)) : 0,
      cornersPerMatch: statMatches ? Number((record.corners / statMatches).toFixed(1)) : 0,
      foulsPerMatch: statMatches ? Number((record.fouls / statMatches).toFixed(1)) : 0,
    };
  });
}

function buildTeamOfWeek(matches, events, lineups, players, teamsById) {
  const completed = matches.filter((match) => match.status === "ft");
  const lookups = buildPlayerLookups(players);
  const matchesById = new Map(matches.map((match) => [match.id, match]));
  const rounds = new Map();
  completed.forEach((match) => {
    const label = match.match_round?.trim() || "Completed matches";
    const entry = rounds.get(label) || { label, matches: [], sort: `${match.match_date || "9999-99-99"}T${match.kickoff || "00:00"}` };
    entry.matches.push(match);
    rounds.set(label, entry);
  });

  return [...rounds.values()].sort((left, right) => left.sort.localeCompare(right.sort)).map((round) => {
    const matchIds = new Set(round.matches.map((match) => match.id));
    const performance = new Map();
    const getPerformance = (player) => {
      if (!player) return null;
      if (!performance.has(player.id)) performance.set(player.id, {
        id: player.id,
        teamId: player.team_id,
        name: player.display_name?.trim() || player.name,
        positionGroup: playerPositionGroup(player.position),
        photoUrl: player.photo_url || null,
        team: teamsById[player.team_id] || null,
        rating: 6.5,
      });
      return performance.get(player.id);
    };

    lineups.filter((lineup) => matchIds.has(lineup.match_id) && lineup.role === "starter").forEach((lineup) => {
      const record = getPerformance(lookups.byId.get(lineup.player_id));
      if (record) record.rating += 0.2;
    });
    events.filter((event) => matchIds.has(event.match_id)).forEach((event) => {
      const record = getPerformance(playerForEvent(event, matchesById, lookups));
      if (record) {
        if (event.type === "goal" && event.goal_type !== "own_goal") record.rating += 1.4;
        if (event.type === "yellow") record.rating -= 0.3;
        if (event.type === "red") record.rating -= 1.2;
      }
      if (event.type === "goal" && event.assist) {
        const assistingRecord = getPerformance(playerForEvent(event, matchesById, lookups, "assist"));
        if (assistingRecord) assistingRecord.rating += 0.9;
      }
    });
    round.matches.forEach((match) => {
      const homeScore = Number(match.home_score) || 0;
      const awayScore = Number(match.away_score) || 0;
      lineups.filter((lineup) => lineup.match_id === match.id && lineup.role === "starter").forEach((lineup) => {
        const record = getPerformance(lookups.byId.get(lineup.player_id));
        if (!record) return;
        const teamWon = (lineup.team_id === match.home_id && homeScore > awayScore) || (lineup.team_id === match.away_id && awayScore > homeScore);
        const teamDrew = homeScore === awayScore;
        const cleanSheet = (lineup.team_id === match.home_id && awayScore === 0) || (lineup.team_id === match.away_id && homeScore === 0);
        if (teamWon) record.rating += 0.3;
        else if (teamDrew) record.rating += 0.1;
        if (cleanSheet && record.positionGroup === "goalkeeper") record.rating += 0.8;
        if (cleanSheet && record.positionGroup === "defender") record.rating += 0.5;
      });
    });

    const available = [...performance.values()]
      .map((record) => ({ ...record, rating: Math.max(4, Math.min(10, Number(record.rating.toFixed(1)))) }))
      .sort((left, right) => right.rating - left.rating || left.name.localeCompare(right.name));
    const selected = [];
    const take = (group, count) => available.filter((player) => player.positionGroup === group && !selected.some((item) => item.id === player.id)).slice(0, count).forEach((player) => selected.push(player));
    take("goalkeeper", 1);
    take("defender", 4);
    take("midfielder", 4);
    take("forward", 2);
    available.filter((player) => !selected.some((item) => item.id === player.id)).slice(0, Math.max(0, 11 - selected.length)).forEach((player) => selected.push(player));
    return { label: round.label, players: selected.slice(0, 11) };
  });
}

export const { read: getLeagueCentre, peek: peekLeagueCentre } = createCentreCache(loadLeagueCentre);

// Match Centre needs only fixtures and teams, not standings for every edition.
const bracketCache = createCentreCache((id) => loadLeagueCentre(id, { bracketOnly: true }));
export function peekTournamentBracket(id) {
  return bracketCache.peek(id) || peekLeagueCentre(id) ||
    bracketCache.peek(id, { allowStale: true }) || peekLeagueCentre(id, { allowStale: true });
}
export function getTournamentBracket(id, { force = false } = {}) {
  const cached = !force && (bracketCache.peek(id) || peekLeagueCentre(id));
  return cached ? Promise.resolve(cached) : bracketCache.read(id, { force });
}

async function loadCompetitionStatsData(matches, teamIds) {
  const ids = matches.map(match => match.id);
  const [events, statistics, lineups, players] = await Promise.all([
    profileRowsByIds("events", "match_id", ids, "id,match_id,type,side,player_id,player,assist,assist_player_id,goal_type,card_type,recipient_type"),
    profileRowsByIds("match_statistics", "match_id", ids, "*"),
    profileRowsByIds("match_lineups", "match_id", ids, "id,match_id,team_id,player_id,role,slot_index"),
    profileRowsByIds("players", "team_id", teamIds, "id,team_id,name,display_name,position,photo_url,number,event_registered"),
  ]);
  return { events, statistics, lineups, players };
}

async function loadLeagueCentre(competitionId, { bracketOnly = false } = {}) {
  if (!supabase || !competitionId) return null;
  const [competitionResult, matchResult, membershipResult] = await Promise.all([
    supabase.from("competitions").select("*").eq("id", competitionId).maybeSingle(),
    supabase.from("matches").select("*").eq("competition_id", competitionId).order("match_date").order("kickoff").order("created_at"),
    supabase.from("competition_teams").select("team_id").eq("competition_id", competitionId),
  ]);
  const competition = throwOnError(competitionResult);
  if (!competition || !["league", "tournament"].includes(competition.competition_type)) return null;
  if (bracketOnly && competition.competition_type !== "tournament") return null;
  const matches = throwOnError(matchResult) || [];
  const publicMatches = matches.map((match) => publicMatchRecord(match));
  const unpublishedMatchIds = new Set(matches.filter(isUnpublishedRetrospectiveMatch).map((match) => match.id));
  const memberships = membershipResult.error ? [] : membershipResult.data || [];
  const teamIds = [...new Set([
    ...memberships.map((entry) => entry.team_id),
    ...matches.flatMap((match) => [match.home_id, match.away_id]),
  ].filter(Boolean))];
  const teams = teamIds.length
    ? throwOnError(await supabase.from("teams").select("*").in("id", teamIds)) || []
    : [];
  const teamsById = Object.fromEntries(teams.map((team) => [team.id, publicTeam(team)]));
  if (competition.competition_type === "tournament") {
    let result = await supabase.from("tournament_editions").select("id,label,completed,knockout_slots,tournament_knockout_rules(config)").eq("competition_id", competitionId).order("label", { ascending: false });
    if (result.error) {
      // Preserve access to actual fixtures if the rules relation is temporarily unavailable.
      console.warn("Could not load knockout rules; using existing fixtures.", result.error.message);
      result = await supabase.from("tournament_editions").select("id,label,completed,knockout_slots").eq("competition_id", competitionId).order("label", { ascending: false });
    }
    const editions = (throwOnError(result) || []).filter((edition) =>
      edition.completed || publicMatches.some((match) => match.edition_id === edition.id && !unpublishedMatchIds.has(match.id)));
    if (publicMatches.some((match) => !match.edition_id) || !editions.length) {
      editions.push({ id: null, label: competition.sub || "Season" });
    }
    const statsData = bracketOnly ? null : await loadCompetitionStatsData(publicMatches.filter(match => !unpublishedMatchIds.has(match.id)), teamIds);
    const seasons = await Promise.all(editions.map(async (edition) => {
      const editionMatches = publicMatches.filter((match) => (match.edition_id || null) === edition.id && !unpublishedMatchIds.has(match.id));
      if (bracketOnly) return { ...edition, matches: editionMatches.map((match) => shapeMatch(match, [], competition)) };
      const registrations = edition.id
        ? throwOnError(await supabase.from("tournament_edition_teams").select("group_number").eq("edition_id", edition.id)) || []
        : [];
      const groups = [...new Set([...editionMatches, ...registrations].map((match) => Number(match.group_number)).filter((number) => number > 0))].sort((a, b) => a - b);
      const ids = new Set(editionMatches.map(match => match.id));
      const editionTeamIds = new Set(editionMatches.flatMap(match => [match.home_id, match.away_id]).filter(Boolean));
      const editionTeams = Object.fromEntries(Object.entries(teamsById).filter(([id]) => editionTeamIds.has(id)));
      const events = statsData.events.filter(event => ids.has(event.match_id));
      const lineups = statsData.lineups.filter(lineup => ids.has(lineup.match_id));
      const statistics = statsData.statistics.filter(stat => ids.has(stat.match_id));
      const players = statsData.players.filter(player => editionTeamIds.has(player.team_id));
      return {
        ...edition,
        matches: editionMatches.map((match) => shapeMatch(match, [], competition)),
        groupTables: await Promise.all(groups.map(async (group) => ({ group, rows: await buildCompetitionTable(competitionId, group, null, edition.id) }))),
        playerStats: buildCompetitionPlayerStats(players, editionMatches, events, lineups, editionTeams, "tournament"),
        teamStats: buildCompetitionTeamStats(editionTeams, editionMatches, events, statistics, "tournament"),
      };
    }));
    return {
      competition: {
        id: competition.id, name: shortBowmarieName(competition.name), country: competition.country || "Ghana",
        logoUrl: competition.logo_url, themeColor: competition.theme_color, competitionType: "tournament",
      },
      teams: teamsById,
      seasons,
    };
  }
  let siblingQuery = supabase.from("competitions").select("*").eq("name", competition.name).eq("competition_type", "league").order("created_at", { ascending: false });
  if (competition.organization_id) siblingQuery = siblingQuery.eq("organization_id", competition.organization_id);
  const [table, statsData, siblingResult] = await Promise.all([
    buildCompetitionTable(competitionId),
    loadCompetitionStatsData(publicMatches.filter(match => !unpublishedMatchIds.has(match.id)), teamIds),
    siblingQuery,
  ]);
  const { events, statistics, lineups, players } = statsData;
  const siblingCompetitions = siblingResult.error ? [competition] : siblingResult.data || [competition];
  const siblingIds = siblingCompetitions.map((item) => item.id);
  const seasonMatchesResult = siblingIds.length
    ? await supabase.from("matches").select("competition_id,status").in("competition_id", siblingIds)
    : { data: [], error: null };
  const seasonMatches = seasonMatchesResult.error ? [] : seasonMatchesResult.data || [];
  const seasonTables = await Promise.all(siblingCompetitions.map((item) => item.id === competitionId ? Promise.resolve(table) : buildCompetitionTable(item.id)));
  const seasons = siblingCompetitions.map((item, index) => {
    const itemMatches = seasonMatches.filter((match) => match.competition_id === item.id);
    const itemTable = seasonTables[index] || [];
    const completed = itemMatches.length > 0 && itemMatches.every((match) => ["ft", "awarded", "cancelled"].includes(match.status));
    return {
      id: item.id,
      label: item.sub || "Season",
      current: item.id === competitionId,
      completed,
      winner: itemTable[0] || null,
      runnerUp: itemTable[1] || null,
    };
  });
  const visibleEvents = events.filter((event) => !unpublishedMatchIds.has(event.match_id));
  const visibleStatistics = statistics.filter((statistic) => !unpublishedMatchIds.has(statistic.match_id));
  const playerStats = buildCompetitionPlayerStats(players, publicMatches, visibleEvents, lineups, teamsById, competition.competition_type);
  const teamStats = buildCompetitionTeamStats(teamsById, publicMatches, visibleEvents, visibleStatistics, competition.competition_type);
  const teamOfWeek = buildTeamOfWeek(publicMatches, visibleEvents, lineups, players, teamsById);
  return {
    competition: {
      id: competition.id,
      name: competition.name,
      sub: competition.sub || null,
      country: competition.country || "Ghana",
      logoUrl: competition.logo_url || null,
      themeColor: competition.theme_color || "#4B125F",
      competitionType: competition.competition_type || "league",
    },
    teams: teamsById,
    matches: matches.map((match) => shapeMatch(match, [], competition)),
    table,
    playerStats,
    teamStats,
    teamOfWeek,
    seasons,
  };
}

function runningScoreAt(events, upto) {
  let home = 0;
  let away = 0;
  for (const event of events) {
    if (event.type === "goal") {
      if (event.side === "home") home += 1;
      else away += 1;
    }
    if (event.id === upto.id) break;
  }
  return { home, away };
}

// IMEC edition-aware standings
async function buildCompetitionTable(competitionId, requestedGroupNumber = null, teamId = null, editionId = null) {
  const competition = throwOnError(await supabase.from("competitions").select("id,competition_type").eq("id", competitionId).maybeSingle());
  const format = competition?.competition_type || "tournament";
  const memberships = throwOnError(await (editionId
    ? supabase.from("tournament_edition_teams").select("team_id,group_number").eq("edition_id", editionId)
    : supabase.from("competition_teams").select("team_id,group_number").eq("competition_id", competitionId))) || [];
  let groupNumber = requestedGroupNumber ? Number(requestedGroupNumber) : null;
  if (format === "tournament" && !groupNumber && teamId) {
    groupNumber = Number(memberships.find((entry) => entry.team_id === teamId)?.group_number || 0) || null;
  }
  const eligibleMemberships = format === "tournament" && groupNumber
    ? memberships.filter((entry) => Number(entry.group_number) === groupNumber)
    : memberships;
  let matchQuery = supabase.from("matches")
    .select("id,home_id,away_id,status,operation_mode,home_score,away_score,group_number,match_round,match_date,kickoff,created_at")
    .eq("competition_id", competitionId)
    .order("match_date", { ascending: true, nullsFirst: true })
    .order("kickoff", { ascending: true, nullsFirst: true })
    .order("created_at", { ascending: true });
  matchQuery = editionId
    ? matchQuery.eq("edition_id", editionId)
    : matchQuery.is("edition_id", null);
  if (format === "tournament" && groupNumber) matchQuery = matchQuery.eq("group_number", groupNumber);
  const matches = (throwOnError(await matchQuery) || []).filter((match) =>
    matchHasStandings({ competitionType: format, groupNumber: match.group_number, round: match.match_round }));
  let teamIds = [...new Set(eligibleMemberships.map((entry) => entry.team_id).filter(Boolean))];
  if (!teamIds.length) teamIds = [...new Set(matches.flatMap((match) => [match.home_id, match.away_id]).filter(Boolean))];
  if (!teamIds.length) return [];
  const teams = throwOnError(await supabase.from("teams").select("id,name,display_name,short,color,logo_url").in("id", teamIds)) || [];
  const rows = {};
  teams.forEach((team) => {
    rows[team.id] = {
      id: team.id,
      name: team.display_name?.trim() || team.name,
      short: team.short,
      color: team.color,
      logoUrl: team.logo_url || null,
      overallRecord: emptyTableRecord(),
      homeRecord: emptyTableRecord(),
      awayRecord: emptyTableRecord(),
    };
  });
  matches.map((match) => publicMatchRecord(match)).filter((match) => ["live", "ht", "et_live", "et_ht", "ft", "awarded"].includes(match.status)).forEach((match) => {
    const home = rows[match.home_id];
    const away = rows[match.away_id];
    if (!home || !away) return;
    const homeScore = Number(match.home_score) || 0;
    const awayScore = Number(match.away_score) || 0;
    const includeInForm = ["ft", "awarded"].includes(match.status);
    applyTableResult(home.overallRecord, homeScore, awayScore, includeInForm);
    applyTableResult(home.homeRecord, homeScore, awayScore, includeInForm);
    applyTableResult(away.overallRecord, awayScore, homeScore, includeInForm);
    applyTableResult(away.awayRecord, awayScore, homeScore, includeInForm);
  });
  return Object.values(rows)
    .map((row) => ({
      id: row.id,
      name: row.name,
      short: row.short,
      color: row.color,
      logoUrl: row.logoUrl,
      ...row.overallRecord,
      homeRecord: row.homeRecord,
      awayRecord: row.awayRecord,
    }))
    .sort(tableRecordSort);
}

function emptyTableRecord() {
  return { pl: 0, w: 0, d: 0, l: 0, gf: 0, ga: 0, pts: 0, form: [] };
}

function applyTableResult(record, goalsFor, goalsAgainst, includeInForm) {
  record.pl += 1;
  record.gf += goalsFor;
  record.ga += goalsAgainst;
  if (goalsFor > goalsAgainst) {
    record.w += 1;
    record.pts += 3;
    if (includeInForm) record.form.push("W");
  } else if (goalsFor < goalsAgainst) {
    record.l += 1;
    if (includeInForm) record.form.push("L");
  } else {
    record.d += 1;
    record.pts += 1;
    if (includeInForm) record.form.push("D");
  }
}

function tableRecordSort(a, b) {
  return b.pts - a.pts
    || (b.gf - b.ga) - (a.gf - a.ga)
    || b.gf - a.gf
    || a.name.localeCompare(b.name);
}

function completedTeamResult(match, teamId, competitionType) {
  if (!isMatchComplete(match, competitionType)) return null;
  const teamIsHome = match.home_id === teamId;
  const teamScore = Number(teamIsHome ? match.home_score : match.away_score) || 0;
  const opponentScore = Number(teamIsHome ? match.away_score : match.home_score) || 0;
  return teamScore > opponentScore ? "W" : teamScore < opponentScore ? "L" : "D";
}

function teamMatchSortValue(match) {
  return `${match.match_date || "0000-00-00"}T${match.kickoff || "00:00"}`;
}

function aggregateTeamStats(matches, statistics, teamId) {
  const completed = matches.filter((match) => ["ft", "awarded"].includes(match.status));
  let statMatches = 0;
  const totals = {
    played: completed.length, wins: 0, draws: 0, losses: 0,
    goalsFor: 0, goalsAgainst: 0, cleanSheets: 0,
    possession: 0, totalShots: 0, shotsOnTarget: 0, corners: 0,
  };
  completed.forEach((match) => {
    const isHome = match.home_id === teamId;
    const scored = Number(isHome ? match.home_score : match.away_score) || 0;
    const conceded = Number(isHome ? match.away_score : match.home_score) || 0;
    totals.goalsFor += scored;
    totals.goalsAgainst += conceded;
    if (conceded === 0) totals.cleanSheets += 1;
    if (scored > conceded) totals.wins += 1;
    else if (scored < conceded) totals.losses += 1;
    else totals.draws += 1;
  });
  statistics.forEach((stat) => {
    const match = matches.find((item) => item.id === stat.match_id);
    if (!match || match.status !== "ft") return;
    statMatches += 1;
    const prefix = match.home_id === teamId ? "home" : "away";
    totals.possession += Number(stat[`${prefix}_possession`]) || 0;
    totals.totalShots += Number(stat[`${prefix}_total_shots`]) || 0;
    totals.shotsOnTarget += Number(stat[`${prefix}_shots_on_target`]) || 0;
    totals.corners += Number(stat[`${prefix}_corners`]) || 0;
  });
  return {
    ...totals,
    statMatches,
    averagePossession: statMatches ? Math.round(totals.possession / statMatches) : 50,
    averageShots: statMatches ? Number((totals.totalShots / statMatches).toFixed(1)) : 0,
    averageShotsOnTarget: statMatches ? Number((totals.shotsOnTarget / statMatches).toFixed(1)) : 0,
    averageCorners: statMatches ? Number((totals.corners / statMatches).toFixed(1)) : 0,
  };
}

export const { read: getTeamCentre, peek: peekTeamCentre } = createCentreCache(loadTeamCentre);

async function loadTeamCentre(teamId) {
  if (!supabase || !teamId) return null;
  const team = throwOnError(await supabase.from("teams").select("*").eq("id", teamId).maybeSingle());
  if (!team) return null;

  const matches = throwOnError(await supabase
    .from("matches")
    .select("*")
    .or(`home_id.eq.${teamId},away_id.eq.${teamId}`)
    .order("match_date")
    .order("kickoff")) || [];
  const publicMatches = matches.map((match) => publicMatchRecord(match));
  const unpublishedMatchIds = new Set(matches.filter(isUnpublishedRetrospectiveMatch).map((match) => match.id));
  const teamIds = [...new Set(matches.flatMap((match) => [match.home_id, match.away_id]).filter(Boolean))];
  const competitionIds = [...new Set(matches.map((match) => match.competition_id).filter(Boolean))];
  const matchIds = matches.map((match) => match.id);
  const [teamsResult, competitionsResult, playersResult, trophiesResult, statisticsResult] = await Promise.all([
    teamIds.length ? supabase.from("teams").select("*").in("id", teamIds) : Promise.resolve({ data: [], error: null }),
    competitionIds.length ? supabase.from("competitions").select("*").in("id", competitionIds) : Promise.resolve({ data: [], error: null }),
    supabase.from("players").select("*").eq("team_id", teamId).order("number", { nullsFirst: false }),
    supabase.from("team_trophies").select("*").eq("team_id", teamId).order("won_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false }),
    matchIds.length ? supabase.from("match_statistics").select("*").in("match_id", matchIds) : Promise.resolve({ data: [], error: null }),
  ]);
  const allTeams = throwOnError(teamsResult) || [];
  const competitions = throwOnError(competitionsResult) || [];
  const players = throwOnError(playersResult) || [];
  const trophies = throwOnError(trophiesResult) || [];
  const statistics = throwOnError(statisticsResult) || [];
  const teamsById = {};
  allTeams.forEach((item) => { teamsById[item.id] = publicTeam(item); });
  const competitionsById = {};
  competitions.forEach((competition) => { competitionsById[competition.id] = competition; });

  const editionIds = [...new Set(matches.map((match) => match.edition_id).filter(Boolean))];
  const editionRows = editionIds.length ? throwOnError(await supabase.from("tournament_editions").select("id,label").in("id", editionIds)) || [] : [];
  const editionLabels = Object.fromEntries(editionRows.map((edition) => [edition.id, edition.label]));
  const shapedMatches = matches.filter((match) => !unpublishedMatchIds.has(match.id)).map((match) => ({
    ...shapeMatch(match, [], competitionsById[match.competition_id]),
    seasonLabel: editionLabels[match.edition_id] || competitionsById[match.competition_id]?.sub || null,
    competitionName: competitionLabel(competitionsById[match.competition_id]?.name, match.competition_id) || "Match",
    result: completedTeamResult(match, teamId, competitionsById[match.competition_id]?.competition_type),
  }));
  const trophyEditions = [...new Set(shapedMatches.filter((match) =>
    match.editionId && match.competitionType === "tournament" && seasonFinal([match])
  ).map((match) => match.editionId))];
  const earnedTrophies = [];
  if (trophyEditions.length) {
    const [editions, finals] = await Promise.all([
      supabase.from("tournament_editions").select("id,label,competition_id").in("id", trophyEditions),
      supabase.from("matches").select("*").in("edition_id", trophyEditions).ilike("match_round", "%final%"),
    ]);
    if (!editions.error && !finals.error) {
      for (const edition of editions.data || []) {
        const competition = competitionsById[edition.competition_id];
        if (competition?.competition_type !== "tournament") continue;
        const final = seasonFinal((finals.data || []).filter((match) => match.edition_id === edition.id)
          .map((match) => shapeMatch(match, [], competition)));
        if (!final || (final.home !== teamId && final.away !== teamId)) continue;
        const placement = matchWinner(final) === teamId ? "Winner" : "Runner-up";
        const normalize = (value) => String(value || "").trim().toLowerCase();
        if (placement === "Winner" && trophies.some((trophy) => normalize(trophy.name) === normalize(competition.name)
            && normalize(trophy.season) === normalize(edition.label))) continue;
        earnedTrophies.push({
          id: `edition-${edition.id}`, name: competition.name, season: edition.label,
          won_on: final.date, image_url: competition.logo_url, competition_id: competition.id,
          placement, country: competition.country,
        });
      }
    }
  }
  const competitiveMatches = [...matches]
    .filter((match) => {
      if (unpublishedMatchIds.has(match.id)) return false;
      const competition = competitionsById[match.competition_id];
      return competition && competition.competition_type !== "friendly" && !/friend(?:ly|lies)/i.test(competition.name || "");
    })
    .sort((a, b) => teamMatchSortValue(b).localeCompare(teamMatchSortValue(a)));
  const tableMatch = competitiveMatches.find((match) => matchHasStandings({
    competitionType: competitionsById[match.competition_id].competition_type,
    groupNumber: match.group_number,
    round: match.match_round,
  }));
  const tableCompetition = tableMatch ? competitionsById[tableMatch.competition_id] : null;
  const table = tableCompetition ? await buildCompetitionTable(tableCompetition.id, tableMatch.group_number, teamId, tableMatch.edition_id || null) : [];

  return {
    team: publicTeam(team),
    teams: teamsById,
    matches: shapedMatches,
    players: players.map((player) => ({
      id: player.id,
      name: player.name,
      displayName: player.display_name?.trim() || null,
      number: player.number,
      position: player.position,
      country: player.country || null,
      dateOfBirth: player.date_of_birth || null,
      photoUrl: player.photo_url || null,
    })),
    trophies: [...earnedTrophies, ...trophies].sort((a, b) => (b.won_on || "").localeCompare(a.won_on || "")).map((trophy) => ({
      id: trophy.id,
      name: competitionLabel(trophy.name, trophy.competition_id),
      season: trophy.season,
      wonOn: trophy.won_on,
      imageUrl: trophy.image_url,
      competitionId: trophy.competition_id || null,
      placement: trophy.placement || "Winner",
      country: trophy.country || null,
    })),
    table,
    tableCompetition: tableCompetition ? { id: tableCompetition.id, name: competitionLabel(tableCompetition.name, tableCompetition.id), sub: editionLabels[tableMatch.edition_id] || tableCompetition.sub, groupNumber: Number(tableMatch.group_number) || null } : null,
    stats: aggregateTeamStats(publicMatches.filter((match) => !unpublishedMatchIds.has(match.id) && !matchAwaitingPenalties(match, competitionsById[match.competition_id]?.competition_type)), statistics.filter((statistic) => !unpublishedMatchIds.has(statistic.match_id)), teamId),
  };
}

// Public player centre: historical match records come from real lineup/event IDs.
export const { read: getPlayerCentre, peek: peekPlayerCentre } = createCentreCache(loadPlayerCentre);

async function readProfileRows(query, orderKey = "id") {
  const rows = [];
  for (let start = 0; ; start += 500) {
    const page = throwOnError(await query().order(orderKey).range(start, start + 499)) || [];
    rows.push(...page);
    if (page.length < 500) return rows;
  }
}
async function profileRowsByIds(table, column, ids, columns = "*") {
  const rows = [];
  for (let index = 0; index < ids.length; index += 100) {
    rows.push(...await readProfileRows(() => supabase.from(table).select(columns).in(column, ids.slice(index, index + 100)), table === "match_statistics" ? "match_id" : "id"));
  }
  return rows;
}
async function loadPlayerCentre(id) {
  if (!supabase || !/^[0-9a-f-]{36}$/i.test(id || "")) return null;
  const player = throwOnError(await supabase.from("players").select("id,team_id,name,display_name,number,position,country,date_of_birth,photo_url").eq("id", id).maybeSingle());
  if (!player) return null;
  const [ownLineups, ownEvents] = await Promise.all([
    readProfileRows(() => supabase.from("match_lineups").select("id,match_id").eq("player_id", id)),
    readProfileRows(() => supabase.from("events").select("id,match_id").or(`player_id.eq.${id},assist_player_id.eq.${id}`)),
  ]);
  const ids = [...new Set([...ownLineups, ...ownEvents].map((row) => row.match_id).filter(Boolean))];
  const matches = await profileRowsByIds("matches", "id", ids);
  const visible = matches.filter((match) => !isUnpublishedRetrospectiveMatch(match) && ["live", "ht", "et_live", "et_ht", "ft"].includes(match.status));
  const matchIds = visible.map((match) => match.id);
  const teamIds = [...new Set([player.team_id, ...visible.flatMap((match) => [match.home_id, match.away_id])].filter(Boolean))];
  const [lineups, events, teams, competitions, editions] = await Promise.all([
    profileRowsByIds("match_lineups", "match_id", matchIds, "id,match_id,team_id,player_id,role,player:player_id(id,name,display_name)"),
    profileRowsByIds("events", "match_id", matchIds),
    profileRowsByIds("teams", "id", teamIds),
    profileRowsByIds("competitions", "id", [...new Set(visible.map((match) => match.competition_id).filter(Boolean))]),
    profileRowsByIds("tournament_editions", "id", [...new Set(visible.map((match) => match.edition_id).filter(Boolean))], "id,label"),
  ]);
  const teamsById = Object.fromEntries(teams.map((team) => [team.id, publicTeam(team)]));
  const comps = Object.fromEntries(competitions.map((item) => [item.id, item]));
  const labels = Object.fromEntries(editions.map((item) => [item.id, item.label]));
  const records = recordedPlayerMatches(player, visible, lineups, events);
  const byMatch = Object.fromEntries(visible.map((match) => [match.id, match]));
  return {
    player: { id, name: player.name, displayName: player.display_name, number: player.number, position: player.position, country: player.country, dateOfBirth: player.date_of_birth, photoUrl: player.photo_url },
    team: teamsById[player.team_id] || null, teams: teamsById,
    records: records.map((record) => {
      const match = byMatch[record.matchId];
      return { ...record, match: { ...shapeMatch(match, [], comps[match.competition_id]), seasonLabel: labels[match.edition_id] || comps[match.competition_id]?.sub || null } };
    }).sort((a, b) => teamMatchSortValue(byMatch[b.matchId]).localeCompare(teamMatchSortValue(byMatch[a.matchId]))),
  };
}

// ---------- identity and organizations ----------
export async function getMyAccess(userId) {
  if (!supabase || !userId) return { profile: null, memberships: [] };
  const [profileResult, membershipResult] = await Promise.all([
    supabase.from("profiles").select("id,email,role,status").eq("id", userId).maybeSingle(),
    supabase.from("organization_members").select("organization_id,role,active").eq("user_id", userId).eq("active", true),
  ]);
  const memberships = throwOnError(membershipResult) || [];
  const organizationIds = memberships.map((membership) => membership.organization_id).filter(Boolean);
  let organizations = [];
  if (organizationIds.length) {
    const organizationResult = await supabase.from("organizations").select("id,name,slug").in("id", organizationIds);
    if (!organizationResult.error) organizations = organizationResult.data || [];
  }
  const organizationsById = Object.fromEntries(organizations.map((organization) => [organization.id, organization]));
  return {
    profile: profileResult.error ? null : profileResult.data,
    memberships: memberships.map((membership) => ({
      ...membership,
      organization: organizationsById[membership.organization_id] || null,
    })),
  };
}

// ---------- organization-scoped admin reads ----------
export async function listTeams(organizationId) {
  const result = await withOrganization(supabase.from("teams").select("*").order("name"), organizationId);
  return throwOnError(result) || [];
}

export async function listCompetitions(organizationId) {
  const result = await withOrganization(supabase.from("competitions").select("*").order("created_at"), organizationId);
  return throwOnError(result) || [];
}

export async function listAdminTournamentEditions(competitionId) {
  if (!competitionId) return [];
  return throwOnError(await supabase.from("tournament_editions")
    .select("id,label,completed").eq("competition_id", competitionId)) || [];
}

export async function listAdminEditionTeams(editionId) {
  if (!editionId) return [];
  return throwOnError(await supabase.from("tournament_edition_teams")
    .select("team_id,group_number").eq("edition_id", editionId)) || [];
}

export async function listCompetitionTeams(competitionId) {
  if (!competitionId) return [];
  return throwOnError(await supabase
    .from("competition_teams")
    .select("competition_id,team_id,group_number,team:team_id(id,name,display_name,short,color,logo_url)")
    .eq("competition_id", competitionId)
    .order("group_number", { ascending: true, nullsFirst: true })) || [];
}

export async function listMatches(organizationId, role, userId) {
  let allowedIds = null;
  if (role === "scorer" && userId) {
    const assignments = throwOnError(await supabase.from("match_scorers").select("match_id").eq("user_id", userId)) || [];
    allowedIds = assignments.map((row) => row.match_id);
    if (!allowedIds.length) return [];
  }
  let query = supabase.from("matches").select("*, competition:competition_id(id,name,sub,competition_type), home:home_id(name,display_name,short,color,logo_url), away:away_id(name,display_name,short,color,logo_url)").order("match_date", { ascending: true }).order("kickoff", { ascending: true }).order("created_at", { ascending: false });
  if (organizationId) query = query.eq("organization_id", organizationId);
  if (allowedIds) query = query.in("id", allowedIds);
  return throwOnError(await query) || [];
}

export const addTeam = (organization_id, name, display_name, short, color) =>
  supabase.from("teams")
    .insert({ organization_id, name, display_name: display_name?.trim() || null, short, color })
    .select("*")
    .single();

export const updateTeam = (id, name, display_name, short, color) =>
  supabase.from("teams").update({ name, display_name: display_name?.trim() || null, short, color }).eq("id", id);

export const updateTeamProfile = (id, values) =>
  supabase.from("teams").update({
    name: values.name,
    display_name: values.display_name?.trim() || null,
    short: values.short,
    color: values.color,
    country: values.country?.trim() || "Ghana",
    logo_url: values.logo_url || null,
    coach_name: values.coach_name?.trim() || null,
    coach_country: values.coach_country?.trim() || null,
    coach_date_of_birth: values.coach_date_of_birth || null,
    coach_photo_url: values.coach_photo_url || null,
  }).eq("id", id);

function competitionIdentity(details = {}) {
  const themeColor = /^#[0-9a-f]{6}$/i.test(details.themeColor || "") ? details.themeColor : "#4B125F";
  return {
    country: details.country?.trim() || "Ghana",
    logo_url: details.logoUrl?.trim() || null,
    theme_color: themeColor.toUpperCase(),
    ...(typeof details.quickPlayers === "boolean" ? { allow_event_players: details.quickPlayers } : {}),
  };
}

export const addCompetition = (organization_id, name, sub, match_duration_minutes = 90, competition_type = "tournament", group_count = 0, teams_per_group = 0, details = {}) =>
  supabase.from("competitions").insert({ organization_id, name, sub, match_duration_minutes, competition_type, group_count, teams_per_group, ...competitionIdentity(details) });

export const updateCompetition = (id, name, sub, match_duration_minutes, competition_type, group_count, teams_per_group, details = {}) =>
  supabase.from("competitions").update({ name, sub: sub?.trim() || null, match_duration_minutes, competition_type, group_count, teams_per_group, ...competitionIdentity(details) }).eq("id", id);

export const deleteCompetition = (id) => supabase.from("competitions").delete().eq("id", id);

export const setCompetitionTeam = (competition_id, team_id, group_number = null) =>
  supabase.from("competition_teams").upsert({ competition_id, team_id, group_number }, { onConflict: "competition_id,team_id" });

export const removeCompetitionTeam = (competition_id, team_id) =>
  supabase.from("competition_teams").delete().eq("competition_id", competition_id).eq("team_id", team_id);

export const createMatch = (organization_id, competition_id, home_id, away_id, kickoff, match_date, group_number = null, details = {}) =>
  supabase.from("matches").insert({
    organization_id,
    competition_id,
    ...(details.editionId ? { edition_id: details.editionId } : {}),
    home_id,
    away_id,
    kickoff,
    match_date,
    group_number,
    status: "scheduled",
    match_round: details.round?.trim() || null,
    venue_name: details.venueName?.trim() || null,
    venue_location: details.venueLocation?.trim() || null,
    venue_capacity: details.venueCapacity ? Number(details.venueCapacity) : null,
    venue_surface: details.venueSurface?.trim() || null,
    weather: details.weather?.trim() || null,
    referee_name: details.refereeName?.trim() || null,
  });

export const updateMatchPreviewDetails = (id, details) =>
  supabase.from("matches").update({
    match_round: details.round?.trim() || null,
    ...(details.homePenalties !== undefined ? {
      home_penalties: details.homePenalties === "" ? null : Number(details.homePenalties),
      away_penalties: details.awayPenalties === "" ? null : Number(details.awayPenalties),
    } : {}),
    venue_name: details.venueName?.trim() || null,
    venue_location: details.venueLocation?.trim() || null,
    venue_capacity: details.venueCapacity ? Number(details.venueCapacity) : null,
    venue_surface: details.venueSurface?.trim() || null,
    weather: details.weather?.trim() || null,
    referee_name: details.refereeName?.trim() || null,
  }).eq("id", id).select("*").single();

export const updateScheduledMatch = (id, values) =>
  supabase.from("matches").update({
    competition_id: values.competitionId,
    home_id: values.homeId || null,
    away_id: values.awayId || null,
    kickoff: values.kickoff,
    match_date: values.matchDate,
    group_number: values.groupNumber ? Number(values.groupNumber) : null,
    match_round: values.round?.trim() || null,
    venue_name: values.venueName?.trim() || null,
    venue_location: values.venueLocation?.trim() || null,
    venue_capacity: values.venueCapacity ? Number(values.venueCapacity) : null,
    venue_surface: values.venueSurface?.trim() || null,
    weather: values.weather?.trim() || null,
    referee_name: values.refereeName?.trim() || null,
  }).eq("id", id).eq("status", "scheduled").select("*").single();

export const deleteScheduledMatch = (id) =>
  supabase.from("matches").delete().eq("id", id).eq("status", "scheduled");

export async function listScorers(organizationId) {
  if (!organizationId) return [];
  const members = throwOnError(await supabase.from("organization_members").select("user_id").eq("organization_id", organizationId).eq("role", "scorer").eq("active", true)) || [];
  const ids = members.map((m) => m.user_id);
  if (!ids.length) return [];
  return throwOnError(await supabase.from("profiles").select("id,email,status").in("id", ids).eq("status", "active")) || [];
}

export async function listMatchScorers(matchIds) {
  if (!matchIds?.length) return {};
  const rows = throwOnError(await supabase.from("match_scorers").select("match_id,user_id").in("match_id", matchIds)) || [];
  return rows.reduce((map, row) => {
    (map[row.match_id] ||= []).push(row.user_id);
    return map;
  }, {});
}

export async function replaceMatchScorer(matchId, userId) {
  const removed = await supabase.from("match_scorers").delete().eq("match_id", matchId);
  if (removed.error) return removed;
  if (!userId) return removed;
  return supabase.from("match_scorers").insert({ match_id: matchId, user_id: userId });
}

// ---------- checked match mutations ----------
export const transitionMatchStatus = (matchId, status) =>
  supabase.rpc("transition_match_status", { p_match_id: matchId, p_status: status });

export const startMatchWithKits = (matchId, homeKitColor, awayKitColor) =>
  supabase.rpc("start_match_with_kits", {
    p_match_id: matchId,
    p_home_kit_color: homeKitColor,
    p_away_kit_color: awayKitColor,
  });

export const joinMatchInProgress = (matchId, homeKitColor, awayKitColor, draft) =>
  supabase.rpc("join_match_in_progress", {
    p_match_id: matchId,
    p_home_kit_color: homeKitColor,
    p_away_kit_color: awayKitColor,
    p_period: draft.period,
    p_elapsed_seconds: draft.elapsedSeconds,
    p_half_time: draft.halfTime,
    p_events: draft.events,
  });

export const resyncLiveMatchClock = (matchId, period, elapsed) =>
  supabase.rpc("resync_live_match_clock", { p_match_id: matchId, p_period: period, p_elapsed_seconds: elapsed });

export const startRetrospectiveMatch = (matchId, homeKitColor, awayKitColor) =>
  supabase.rpc("start_retrospective_match", {
    p_match_id: matchId,
    p_home_kit_color: homeKitColor,
    p_away_kit_color: awayKitColor,
  });

export const transitionRetrospectiveMatch = (matchId, status) =>
  supabase.rpc("transition_retrospective_match", {
    p_match_id: matchId,
    p_status: status,
  });

export const enableRetrospectiveRecording = (matchId) =>
  supabase.rpc("enable_retrospective_recording", { p_match_id: matchId });

export const manageMatch = (matchId, action, details = {}) =>
  supabase.rpc("admin_manage_match", {
    p_match_id: matchId,
    p_action: action,
    p_reason: details.reason?.trim() || "",
    p_winner_side: details.winnerSide || null,
    p_home_score: details.homeScore == null ? null : Number(details.homeScore),
    p_away_score: details.awayScore == null ? null : Number(details.awayScore),
    p_new_match_date: details.matchDate || null,
    p_new_kickoff: details.kickoff || null,
  });

export const setStatus = transitionMatchStatus;

export const reopenMatch = (matchId, reason) =>
  supabase.rpc("reopen_match", { p_match_id: matchId, p_reason: reason });

export const setMatchStoppageTime = (matchId, minutes) =>
  supabase.rpc("set_match_stoppage_time", { p_match_id: matchId, p_minutes: minutes });

export const recordMatchEvent = (matchId, event) => {
  const timing = event.timing;
  if (event.quickName) return supabase.rpc("record_event_with_new_player", {
    p_match_id: matchId, p_type: event.type, p_side: event.side,
    p_name: event.quickName, p_number: event.quickNumber ?? null,
    p_card_type: event.card_type || null, p_card_reason: event.card_reason || null,
    p_recipient_type: event.recipient_type || null,
    p_display_minute: timing?.displayMinute ?? null, p_elapsed_seconds: timing?.elapsedSeconds ?? null, p_period: timing?.period ?? null,
  });
  if (timing) {
    return supabase.rpc("record_match_event_at", {
      p_match_id: matchId,
      p_type: event.type,
      p_side: event.side,
      p_player_id: event.player_id || null,
      p_player: event.player || null,
      p_assist: event.assist || null,
      p_goal_type: event.type === "goal" ? (event.goal_type || "normal_goal") : null,
      p_card_type: event.card_type || null,
      p_card_reason: event.card_reason || null,
      p_recipient_type: event.recipient_type || null,
      p_display_minute: timing.displayMinute,
      p_elapsed_seconds: timing.elapsedSeconds,
      p_period: timing.period,
    });
  }
  return supabase.rpc("record_match_event", {
    p_match_id: matchId,
    p_type: event.type,
    p_side: event.side,
    p_player_id: event.player_id || null,
    p_player: event.player || null,
    p_assist: event.assist || null,
    p_goal_type: event.type === "goal" ? (event.goal_type || "normal_goal") : null,
    p_card_type: event.card_type || null,
    p_card_reason: event.card_reason || null,
    p_recipient_type: event.recipient_type || null,
  });
};

export const attributeMatchGoal = (eventId, details = {}) =>
  supabase.rpc("attribute_match_goal_details", {
    p_event_id: eventId,
    p_player_id: details.player_id || null,
    p_assist_id: details.assist_id || null,
    p_goal_type: details.goal_type || "normal_goal",
    p_player_name: details.player_name || null,
    p_player_number: details.player_number ?? null,
    p_assist_name: details.assist_name || null,
  });

export const enableMatchEventPlayers = (matchId) =>
  supabase.rpc("enable_match_event_players", { p_match_id: matchId });

export const attributeMatchEventPlayer = (eventId, details = {}) =>
  supabase.rpc("attribute_match_event_player", {
    p_event_id: eventId, p_player_id: details.player_id || null,
    p_player_name: details.player_name || null, p_player_number: details.player_number ?? null,
  });

export const correctMatchCard = (eventId, action, details = {}) =>
  supabase.rpc("correct_match_card", {
    p_event_id: eventId, p_action: action, p_side: details.side || null,
    p_card_type: details.cardType || null, p_recipient_type: details.recipientType || null,
    p_player_id: details.playerId || null, p_card_reason: details.cardReason || null,
    p_player_name: details.name || null, p_player_number: details.number ?? null,
  });

export const deleteMatchEvent = (eventId) =>
  supabase.rpc("delete_match_event", { p_event_id: eventId });

export const correctMatchEventTime = (event, timing) =>
  supabase.rpc("correct_match_event_time", {
    p_event_id: event.id,
    p_period: timing.period,
    p_display_minute: timing.displayMinute,
    p_expected_period: event.period ?? null,
    p_expected_display_minute: event.display_minute ?? null,
    p_expected_minute: event.minute ?? null,
    p_expected_elapsed_seconds: event.elapsed_seconds ?? null,
  });

export async function getMatchRaw(id) {
  return throwOnError(await supabase.from("matches").select("*, competition:competition_id(*)").eq("id", id).maybeSingle());
}

export async function getEvents(id) {
  return throwOnError(await supabase.from("events").select("*").eq("match_id", id).order("period").order("elapsed_seconds").order("created_at")) || [];
}

export async function getMatchStats(matchId) {
  const result = await supabase.from("match_statistics").select("*").eq("match_id", matchId).maybeSingle();
  return normalizeMatchStats(throwOnError(result));
}

export function saveMatchStats(matchId, stats) {
  const values = normalizeMatchStats(stats);
  return supabase
    .from("match_statistics")
    .upsert({
      match_id: matchId,
      ...values,
      manual_entry: true,
      updated_at: new Date().toISOString(),
    }, { onConflict: "match_id" })
    .select("*")
    .single();
}

export async function getMatchLineups(matchId) {
  if (!supabase) return {};
  return shapeMatchLineups(throwOnError(await matchLineupQuery(matchId)) || []);
}

export async function saveMatchLineup(matchId, teamId, lineup) {
  const validation = lineupNumberError(lineup);
  if (validation) return { error: new Error(validation) };
  const starters = [];
  const starterSlots = [];
  (lineup.starters || []).forEach((playerId, slotIndex) => {
    if (!playerId) return;
    starters.push(playerId);
    starterSlots.push(slotIndex);
  });
  const result = await supabase.rpc("save_numbered_match_lineup_with_captain", {
    p_match_id: matchId,
    p_team_id: teamId,
    p_formation: lineup.formation || null,
    p_starters: starters,
    p_starter_slots: starterSlots,
    p_substitutes: lineup.substitutes || [],
    p_shirt_numbers: [...starters, ...(lineup.substitutes || [])].map((playerId) => {
      const number = String(lineup.numbers?.[playerId] ?? "").trim();
      return number === "" ? null : Number(number);
    }),
    p_captain_id: eligibleCaptainId(starters, lineup.captainId),
  });
  if (!result.error) matchCache.invalidate(matchId);
  return result;
}

export async function setLiveMatchCaptain(matchId, teamId, playerId) {
  const result = await supabase.rpc("set_live_match_captain", {
    p_match_id: matchId, p_team_id: teamId, p_player_id: playerId,
  });
  if (!result.error) matchCache.invalidate(matchId);
  return result;
}

export async function getMatchPositionSwaps(matchId) {
  return throwOnError(await supabase.from("match_tactical_swaps").select("*").eq("match_id", matchId).order("created_at")) || [];
}

export const swapMatchPlayers = (matchId, teamId, firstPlayerId, secondPlayerId) =>
  supabase.rpc("swap_match_players", {
    p_match_id: matchId, p_team_id: teamId, p_first_player_id: firstPlayerId, p_second_player_id: secondPlayerId,
  });

export const recordLineupSubstitution = (matchId, side, incomingId, outgoingId, timing = null) =>
  supabase.rpc("record_lineup_substitution", {
    p_match_id: matchId, p_side: side, p_incoming_id: incomingId, p_outgoing_id: outgoingId,
    p_display_minute: timing?.displayMinute ?? null, p_elapsed_seconds: timing?.elapsedSeconds ?? null, p_period: timing?.period ?? null,
  });

// ---------- players (squads) ----------
export async function listPlayers(teamId) {
  return throwOnError(await supabase.from("players").select("*").eq("team_id", teamId).order("number", { nullsFirst: false })) || [];
}

export const addPlayer = (team_id, name, number, position, details = {}) =>
  supabase.from("players").insert({
    team_id,
    name,
    display_name: details.display_name?.trim() || null,
    number: number || null,
    position: position || null,
    country: details.country?.trim() || "Ghana",
    date_of_birth: details.date_of_birth || null,
    photo_url: details.photo_url || null,
  });

export const updatePlayer = (id, values) => supabase.from("players").update({
  name: values.name,
  display_name: values.display_name?.trim() || null,
  ...(Object.prototype.hasOwnProperty.call(values, "number") ? { number: values.number || null } : {}),
  position: values.position || null,
  country: values.country?.trim() || "Ghana",
  date_of_birth: values.date_of_birth || null,
  photo_url: values.photo_url || null,
  ...(values.verify_event_profile === true ? { event_registered: false } : {}),
}).eq("id", id);

export const deletePlayer = (id) => supabase.from("players").delete().eq("id", id);

export async function listTeamTrophies(teamId) {
  return throwOnError(await supabase.from("team_trophies").select("*").eq("team_id", teamId).order("won_on", { ascending: false, nullsFirst: false }).order("created_at", { ascending: false })) || [];
}

export const addTeamTrophy = (team_id, values) => supabase.from("team_trophies").insert({
  team_id,
  name: values.name,
  season: values.season?.trim() || null,
  won_on: values.won_on || null,
  image_url: values.image_url || null,
});

export const updateTeamTrophy = (id, values) => supabase.from("team_trophies").update({
  name: values.name,
  season: values.season?.trim() || null,
  won_on: values.won_on || null,
  image_url: values.image_url || null,
}).eq("id", id);

export const deleteTeamTrophy = (id) => supabase.from("team_trophies").delete().eq("id", id);

export async function uploadTeamMedia(file, teamId, kind) {
  if (!file) return null;
  if (!file.type?.match(/^image\/(jpeg|png|webp)$/)) throw new Error("Use a JPG, PNG or WebP image.");
  if (file.size > 5 * 1024 * 1024) throw new Error("Image must be 5 MB or smaller.");
  const extension = file.name.split(".").pop()?.toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
  const randomPart = typeof crypto !== "undefined" && crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const path = `${teamId}/${kind}/${randomPart}.${extension}`;
  const uploaded = await supabase.storage.from("team-media").upload(path, file, { cacheControl: "3600", upsert: false });
  if (uploaded.error) throw uploaded.error;
  return supabase.storage.from("team-media").getPublicUrl(path).data.publicUrl;
}
