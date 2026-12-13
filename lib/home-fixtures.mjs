import { groupFixtureRows, knockoutRound } from "./tournament.mjs";

export function competitionPagePath(competition) {
  if (!competition?.id || competition.id === "_none" || !["league", "tournament"].includes(competition.competitionType)) return null;
  const base = `/league/${encodeURIComponent(competition.id)}`;
  if (competition.competitionType !== "tournament") return base;
  return `${base}?edition=${encodeURIComponent(competition.editionId || "legacy")}`;
}

// A competition can have multiple editions on the same date. Never link a
// combined header to an arbitrary edition or label a historic fixture as current.
export function homeFixtureSections(competition) {
  const sections = new Map();
  for (const match of competition.matches) {
    const type = match.competitionType || competition.competitionType;
    const editionId = type === "tournament" ? match.editionId || null : null;
    const round = type === "tournament" ? knockoutRound(match.round) : null;
    const stage = round?.name || (type === "tournament" && (match.groupNumber || /\bgroup\b/i.test(match.round || "")) ? "Group Stage" : "");
    const key = JSON.stringify([editionId, stage]);
    if (!sections.has(key)) sections.set(key, {
      ...competition, key, competitionType: type, editionId, stage,
      sub: editionId ? (competition.editionLabels?.[editionId] || null) : competition.sub,
      matches: [],
    });
    sections.get(key).matches.push(match);
  }
  return [...sections.values()];
}

const kickoffOrder = (match) => match.time && /^\d{2}:\d{2}/.test(match.time) ? match.time.slice(0, 5) : "99:99";
export function dailyFixtureGroups(matches) {
  // Keep the group captions, but show the group with the earliest kickoff first.
  return groupFixtureRows(matches).map((group) => ({
    ...group,
    matches: [...group.matches].sort((a, b) => kickoffOrder(a).localeCompare(kickoffOrder(b))),
  })).sort((a, b) => kickoffOrder(a.matches[0]).localeCompare(kickoffOrder(b.matches[0])));
}

export function shortStageLabel(stage) {
  return ({ "Group Stage": "Groups", "Quarter-finals": "QF", "Semi-finals": "SF", "Third place": "Bronze" })[stage] || stage;
}

export function compactEditionLabel(label) {
  return String(label || "").trim().replace(/^(\d{4})\s*[/\-]\s*\d{2}(\d{2})$/, "$1/$2");
}
