// Presentation helpers only. Tournament rankings and qualification are computed
// by the existing tournament engine and must not be sorted here.
export function standingsColumns(view) {
  return view === "short" ? ["MP", "GD", "PTS"] : view === "form" ? ["MP", "Form", "PTS"] : ["MP", "W", "D", "L", "GF:GA", "GD", "PTS"];
}
export function standingsValues(row) {
  const gd = row.gf - row.ga;
  return { MP: row.pl, W: row.w, D: row.d, L: row.l, "GF:GA": `${row.gf}:${row.ga}`, GD: gd > 0 ? `+${gd}` : String(gd), PTS: row.pts, Form: (row.form || []).slice(-5) };
}
export function leagueScopedRows(rows, scope) {
  return rows.map((team) => ({ ...team, ...(scope === "home" ? team.homeRecord || team : scope === "away" ? team.awayRecord || team : team) }))
    .sort((left, right) => right.pts - left.pts || (right.gf - right.ga) - (left.gf - left.ga) || right.gf - left.gf || left.name.localeCompare(right.name));
}
export function qualificationMarker(status) {
  if (!status) return null;
  if (status === "direct" || status === "provisional") return { kind: "direct", label: status === "direct" ? "qualified" : "in a qualification place" };
  return { kind: "third", label: status === "third" ? "qualified" : "possible qualification" };
}

// The engine retains its historical label; display the actual eight-team round.
export function qualificationDisplayLabel(label) {
  return label === "1/8" ? "the quarter-finals" : label;
}
