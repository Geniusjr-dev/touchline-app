import { isMatchComplete, isMatchInProgress, shootoutSummary } from "./shootout-phase.mjs";

// Keep match information together and in the same relative order before and
// after kickoff. Only live action is promoted ahead of it.
export function matchFactsSections(match) {
  const live = isMatchInProgress(match);
  const ended = isMatchComplete(match);
  if (!live && !ended) return ["information"];
  const shootout = shootoutSummary(match);
  if (!shootout) return ["timeline", "information"];
  return live
    ? ["shootout", "timeline", "information"]
    : ["timeline", "shootout", "information"];
}

function sortValue(event) {
  // db.js already shapes m as period * 100000 + elapsed seconds.
  // This keeps first-half added time ahead of second-half events.
  if (event.type === "half") return 199999;
  if (event.type === "full") return 999999;
  const value = Number(event.m);
  return Number.isFinite(value) ? value : 0;
}

export function matchFactsTimeline(match, events = []) {
  const currentPeriod = Number(match.current_period || 0);
  const endLabel = shootoutSummary(match) ? (currentPeriod >= 3 ? "AET" : "NT") : "FT";
  const firstHalfEvents = events.filter(event => Number(event.period || 1) === 1);
  const halfScore = ["home", "away"].map(side =>
    firstHalfEvents.filter(event => event.type === "goal" && event.side === side).length
  ).join(" - ");
  const fullScore = `${match.hs ?? 0} - ${match.as ?? 0}`;
  const timeline = events.map(event => {
    if (event.type === "half") return { ...event, label: "HT", score: event.score ?? halfScore };
    if (event.type === "full") return { ...event, label: endLabel, score: event.score ?? fullScore };
    return event;
  });

  const showHalfTime = match.status === "ht" || match.status === "ft" || currentPeriod >= 2;
  if (showHalfTime && !timeline.some(event => event.type === "half")) {
    timeline.push({ id: "facts-half-time", type: "half", label: "HT", score: halfScore, m: 199999 });
  }
  if (match.status === "ft" && !timeline.some(event => event.type === "full")) {
    timeline.push({ id: "facts-end-of-play", type: "full", label: endLabel, score: fullScore, m: 999999 });
  }

  // The database's chronological order breaks ties by creation time. Stable
  // sorting, followed by reversal only while live, retains that tie-break.
  const ordered = timeline.sort((a, b) => sortValue(a) - sortValue(b));
  return isMatchInProgress(match) ? ordered.reverse() : ordered;
}

export function matchFactsShootoutKicks(match, kicks) {
  // Named kicks form a vertical timeline. Anonymous kick grids remain in
  // natural kick order, as each team's columns represent consecutive kicks.
  return isMatchInProgress(match) ? [...kicks].reverse() : kicks;
}
