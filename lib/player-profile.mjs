// Player records only: never infer an appearance from an unused substitute.
const played = new Set(["live", "ht", "et_live", "et_ht", "ft"]);
const normal = (name) => String(name || "").trim().toLowerCase().replace(/\s+/g, " ");
export function playerAge(date, today = new Date()) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const birth = new Date(`${date}T00:00:00Z`);
  if (!Number.isFinite(birth.getTime()) || birth.toISOString().slice(0, 10) !== date || birth > today) return null;
  return today.getUTCFullYear() - birth.getUTCFullYear() - (today.toISOString().slice(5, 10) < date.slice(5, 10) ? 1 : 0);
}
export function squadPosition(position) {
  const value = normal(position);
  if (/goal|keeper|\bgk\b/.test(value)) return "Goalkeepers";
  if (/def|back|^(cb|lb|rb|lwb|rwb|df)$/.test(value)) return "Defenders";
  if (/mid|^(cm|dm|am|cdm|cam|lm|rm|mf)$/.test(value)) return "Midfielders";
  if (/forward|striker|wing|attack|^(st|cf|lw|rw|fw)$/.test(value)) return "Forwards";
  return "Other players";
}
export function recordedPlayerMatches(player, matches, lineups, events) {
  const result = [];
  for (const match of matches) {
    if (!played.has(match.status) || (match.operation_mode === "retrospective" && match.status !== "ft")) continue;
    const roster = lineups.filter((row) => row.match_id === match.id);
    const own = roster.find((row) => row.player_id === player.id);
    const teamId = own?.team_id || player.team_id;
    const side = match.home_id === teamId ? "home" : match.away_id === teamId ? "away" : null;
    const matchEvents = events.filter((event) => event.match_id === match.id);
    const direct = matchEvents.filter((event) => event.player_id === player.id && event.recipient_type !== "team_official" && event.recipient_type !== "coach" && event.recipient_type !== "staff");
    // Assist names are stored without a player ID. Count only unambiguous
    // names in the recorded team lineup; never guess from a current squad.
    const assistIsPlayer = (event) => {
      if (!side || event.side !== side) return false;
      if (event.assist_player_id) return event.assist_player_id === player.id;
      if (!normal(event.assist)) return false;
      const names = roster.filter((row) => row.team_id === teamId && [row.player?.name, row.player?.display_name].some((name) => normal(name) === normal(event.assist)));
      return names.length === 1 && names[0].player_id === player.id;
    };
    const goals = direct.filter((event) => event.type === "goal" && event.goal_type !== "own_goal").length;
    const assists = matchEvents.filter((event) => event.type === "goal" && event.goal_type !== "own_goal" && assistIsPlayer(event)).length;
    const entered = direct.some((event) => event.type === "sub" && event.side === side);
    const appeared = own?.role === "starter" || entered || goals > 0 || assists > 0 || direct.some((event) => event.type === "goal");
    const yellowCards = direct.filter((event) => event.type === "yellow").length;
    const redCards = direct.filter((event) => event.type === "red").length;
    if (!own && !direct.length && !assists) continue;
    result.push({ matchId: match.id, appeared, started: own?.role === "starter", listed: !!own, goals, assists, yellowCards, redCards });
  }
  return result;
}
export function playerTotals(records) {
  return records.reduce((sum, item) => ({ appearances: sum.appearances + Number(item.appeared), starts: sum.starts + Number(item.started), goals: sum.goals + item.goals, assists: sum.assists + item.assists, yellowCards: sum.yellowCards + item.yellowCards, redCards: sum.redCards + item.redCards }), { appearances: 0, starts: 0, goals: 0, assists: 0, yellowCards: 0, redCards: 0 });
}
export function profileSeasonKey(match) {
  return match.editionId || match.competitionId || "other";
}
export function profileSeasons(matches) {
  const groups = new Map();
  for (const match of [...matches].sort((a, b) => (b.date || "").localeCompare(a.date || ""))) {
    const key = profileSeasonKey(match);
    if (!groups.has(key)) groups.set(key, { key, label: [match.competitionName || match.compName || "Matches", match.seasonLabel].filter(Boolean).join(" · ") });
  }
  return [...groups.values()];
}
