import { isMatchInProgress } from './shootout-phase.mjs';
import { competitionLabel } from './competition-name.mjs';

export const isLiveFixture = (match) => isMatchInProgress(match);
export function followedFixtures(feed, items, today) {
  const ids = (type) => new Set(items.filter((item) => item.type === type).map((item) => item.id));
  const teams = ids('team'), competitions = ids('competition'), matches = ids('match');
  const found = new Map();
  for (const competition of feed?.competitions || []) {
    for (const match of competition.matches || []) {
      if (!matches.has(match.id) && !competitions.has(competition.id) && !teams.has(match.home) && !teams.has(match.away)) continue;
      if (!isLiveFixture(match) && !(match.status === 'scheduled' && (!match.date || match.date >= today))) continue;
      found.set(match.id, match);
    }
  }
  return [...found.values()].sort((a, b) => Number(isLiveFixture(b)) - Number(isLiveFixture(a)) ||
    `${a.date || '9999'} ${a.time || '99:99'}`.localeCompare(`${b.date || '9999'} ${b.time || '99:99'}`)).slice(0, 30);
}

export function newsForFollowing(posts, follows) {
  const teams = new Set(follows.filter((item) => item.type === 'team').map((item) => item.id));
  const competitions = new Set(follows.filter((item) => item.type === 'competition').map((item) => item.id));
  return (posts || []).filter((post) => teams.has(post.team_id) || competitions.has(post.competition_id));
}

export function newsExcerpt(body, limit = 150) {
  const clean = String(body || '').replace(/\s+/g, ' ').trim();
  if (clean.length <= limit) return clean;
  const end = clean.lastIndexOf(' ', limit);
  return `${clean.slice(0, end > limit / 2 ? end : limit).trimEnd()}…`;
}

export function safeCoverUrl(value) {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === 'https:' && !url.username && !url.password ? url.href : null; }
  catch { return null; }
}

export function searchPattern(value) {
  return `%${value.replace(/[\\%_]/g, '\\$&')}%`;
}

export function rankSearchRows(rows, query) {
  const q = query.toLowerCase().trim();
  const score = (row) => {
    const names = [row.name, ...(row.aliases || [])].filter(Boolean).map((name) => name.toLowerCase());
    return names.includes(q) ? 0 : names.some((name) => name.startsWith(q)) ? 1 : names.some((name) => name.includes(q)) ? 2 : 3;
  };
  return [...new Map(rows.map((row) => [row.id, row])).values()]
    .sort((a, b) => score(a) - score(b) || a.name.localeCompare(b.name)).slice(0, 20);
}
export const searchCompetitionName = (row) => competitionLabel(row.name, row.id);
