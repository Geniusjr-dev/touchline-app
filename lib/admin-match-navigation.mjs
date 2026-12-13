import { fixtureStages } from "./tournament.mjs";

export const LEGACY_EDITION = "legacy";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function competitionMatchesPath(competitionId, editionId = null) {
  if (!competitionId || !(UUID.test(competitionId) || competitionId === "unassigned")) return "/admin/matches";
  const path = `/admin/matches/competition/${competitionId}`;
  return editionId && (UUID.test(editionId) || editionId === LEGACY_EDITION) ? `${path}?edition=${editionId}` : path;
}

export function matchReturnPath(match, origin) {
  // Only accept local, well-formed competition routes, never arbitrary URLs.
  const valid = typeof origin === "string" && /^\/admin\/matches\/competition\/([^/?]+)(?:\?edition=([^/?&]+))?$/.exec(origin);
  if (valid && competitionMatchesPath(valid[1], valid[2]) === origin) return origin;
  if (!match) return "/admin/matches";
  return competitionMatchesPath(match.competition_id || "unassigned", match.edition_id || (match.competition?.competition_type === "tournament" ? LEGACY_EDITION : null));
}

export function adminMatchPath(matchId, origin, edit = false) {
  const path = `/admin/${edit ? "matches" : "match"}/${matchId}`;
  return `${path}?returnTo=${encodeURIComponent(origin)}`;
}

export function editionGroups(editions, matches, legacyLabel = "Unassigned season", includeEmpty = true) {
  const groups = new Map(editions.map((edition) => [edition.id, { ...edition, matches: [] }]));
  for (const match of matches) {
    const id = match.edition_id || LEGACY_EDITION;
    if (!groups.has(id)) groups.set(id, { id, label: id === LEGACY_EDITION ? legacyLabel : "Season (label unavailable)", matches: [] });
    groups.get(id).matches.push(match);
  }
  return [...groups.values()].filter((group) => includeEmpty || group.matches.length).sort((a, b) => {
    if (a.id === LEGACY_EDITION) return 1;
    if (b.id === LEGACY_EDITION) return -1;
    return String(b.label).localeCompare(String(a.label), undefined, { numeric: true });
  });
}

export function adminMatchStages(matches) {
  return fixtureStages(matches.map((match) => ({ ...match, round: match.match_round, groupNumber: match.group_number, date: match.match_date, time: match.kickoff })));
}
