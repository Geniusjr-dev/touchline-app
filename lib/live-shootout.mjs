export function shootoutProgress(state) {
  const home = [];
  const away = [];
  const other = state.firstSide === "home" ? "away" : "home";
  state.kicks.forEach((goal, index) => {
    const side = index % 2 === 0 ? state.firstSide : other;
    (side === "home" ? home : away).push(goal);
  });
  const homeScore = home.filter(Boolean).length;
  const awayScore = away.filter(Boolean).length;
  const n = state.kicks.length;
  const decisive = n <= 10
    ? homeScore > awayScore + 5 - away.length || awayScore > homeScore + 5 - home.length
    : n % 2 === 0 && homeScore !== awayScore;
  return { home, away, homeScore, awayScore, decisive, nextSide: n % 2 === 0 ? state.firstSide : other };
}
