import { isMatchComplete, matchAwaitingPenalties, shootoutSummary } from "./shootout-phase.mjs";

// Presentation only. This never changes official results, form or standings.
export const TEAM_FIXTURE_RESULT_COLORS = Object.freeze({
  W: "#167044",
  L: "#b32b3a",
  D: "#5f6772",
});

const playing = new Set(["live", "ht", "et_live", "et_ht"]);

function scoreNumber(value) {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 0 ? number : null;
}

function scoreResult(home, away, isHome) {
  if (home === away) return "D";
  return (home > away) === isHome ? "W" : "L";
}

export function teamFixtureDisplay(match, teamId) {
  const done = isMatchComplete(match);
  const awaiting = matchAwaitingPenalties(match);
  const cancelled = match.status === "cancelled" && !match.abandoned;
  const home = scoreNumber(match.hs);
  const away = scoreNumber(match.as);
  const showScore = Boolean(match.abandoned) || done || awaiting || playing.has(match.status);
  const hasScore = home !== null && away !== null;
  const isParticipant = Boolean(teamId && match.home && match.away && match.home !== match.away && (teamId === match.home || teamId === match.away));
  const homePens = scoreNumber(match.shootout?.home);
  const awayPens = scoreNumber(match.shootout?.away);
  const decidedOnPens = done && hasScore && home === away && homePens !== null && awayPens !== null && homePens !== awayPens;
  const penLoser = decidedOnPens ? (homePens > awayPens ? match.away : match.home) : null;

  let outcome = null;
  if (done && hasScore && isParticipant) {
    outcome = scoreResult(home, away, match.home === teamId);
  }

  const scoreText = showScore ? (hasScore ? `${home} - ${away}` : "TBD") : String(match.time || "TBD").slice(0, 5);
  const outcomeLabel = { W: "Win", L: "Loss", D: "Draw" }[outcome] || null;
  return {
    showScore, scoreText, outcome, outcomeLabel,
    resultColor: TEAM_FIXTURE_RESULT_COLORS[outcome] || null,
    penLoser, decidedOnPens, cancelled, awaiting, shootout: shootoutSummary(match),
    // Ordinary finished fixtures already communicate the result through their score.
    // Keep all exceptional/live statuses, including an awarded result.
    showStatus: awaiting || Boolean(match.abandoned) || !["scheduled", "ft"].includes(match.status),
  };
}

export function visibleFixtureCompetition(match) {
  const name = String(match.competitionName || "").trim();
  const season = String(match.seasonLabel || "").trim();
  const comparable = v => v.toLowerCase().replace(/\s+/g, " ");
  return [name, season && comparable(name) !== comparable(season) && !comparable(name).endsWith(" " + comparable(season)) ? season : ""].filter(Boolean).join(" · ");
}
