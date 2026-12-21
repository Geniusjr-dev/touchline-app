import { knockoutRound } from "./tournament.mjs";
import { shootoutProgress } from "./live-shootout.mjs";

const score = value => typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
const pair = m => [score(m?.hs ?? m?.home_score), score(m?.as ?? m?.away_score)];
const penaltyPair = m => [score(m?.shootout?.home ?? m?.home_penalties), score(m?.shootout?.away ?? m?.away_penalties)];

export function directPenaltyKnockout(m, competitionType) {
  const type = competitionType ?? m?.competitionType ?? m?.competition?.competition_type ?? m?.competition_type;
  return type === "tournament" && !Number(m?.groupNumber ?? m?.group_number ?? 0) && Boolean(knockoutRound(m?.round ?? m?.match_round));
}

export function shootoutPhase(m, competitionType) {
  if (!m || m.abandoned || !["ft", "awarded"].includes(m.status)) return null;
  const [home, away] = pair(m);
  if (home === null || home !== away) return null;
  const homeId = m.home_id ?? m.home, awayId = m.away_id ?? m.away;
  if (!homeId || !awayId || homeId === awayId) return null;
  const [homePens, awayPens] = penaltyPair(m);
  if (homePens !== null && awayPens !== null && homePens !== awayPens) return "complete";
  if (m.status !== "ft") return null;
  const state = m.liveShootout ?? m.live_shootout;
  if (state && Array.isArray(state.kicks) && ["home", "away"].includes(state.firstSide)) return "live";
  return directPenaltyKnockout(m, competitionType) ? "pending" : null;
}

export function matchAwaitingPenalties(m, competitionType) {
  const phase = shootoutPhase(m, competitionType);
  return phase === "pending" || phase === "live";
}

export function isMatchInProgress(m, competitionType) {
  if (m?.operation_mode === "retrospective" && m.status !== "ft") return false;
  return ["live", "ht", "et_live", "et_ht"].includes(m?.status) || matchAwaitingPenalties(m, competitionType);
}

export function isMatchComplete(m, competitionType) {
  return Boolean(m && !m.abandoned && ["ft", "awarded"].includes(m.status) && !matchAwaitingPenalties(m, competitionType));
}

export function publicMatchStatus(m, competitionType) {
  const phase = shootoutPhase(m, competitionType);
  return phase === "pending" ? "pen_pending" : phase === "live" ? "pen_live" : phase === "complete" ? "pen_complete" : m?.status;
}

export function shootoutSummary(m, competitionType) {
  const phase = shootoutPhase(m, competitionType);
  if (phase === "complete") {
    const [home, away] = penaltyPair(m);
    return { phase, home, away, message: `Pen ${home} - ${away}` };
  }
  if (phase === "live") {
    const p = shootoutProgress(m.liveShootout ?? m.live_shootout);
    return { phase, home: p.homeScore, away: p.awayScore, message: `Penalties live · ${p.homeScore} - ${p.awayScore}` };
  }
  if (phase === "pending") return { phase, home: null, away: null, message: "Awaiting penalties" };
  return null;
}
