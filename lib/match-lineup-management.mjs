export const lineupPlayerIds = (lineup) => [...(lineup.starters || []).filter(Boolean), ...(lineup.substitutes || [])];

export function lineupNumberError(lineup) {
  const numbers = lineupPlayerIds(lineup).map((id) => String(lineup.numbers?.[id] ?? "").trim());
  if (numbers.some((number) => !/^\d{1,2}$/.test(number) || Number(number) < 1 || Number(number) > 99)) {
    return "Enter a shirt number from 1 to 99 for every starter and substitute.";
  }
  if (new Set(numbers.map(Number)).size !== numbers.length) return "Each player must have a different shirt number for this match.";
  return "";
}

const eventTime = (event) => Number(event.elapsed_seconds ?? (event.minute || 0) * 60);
export function lineupEventOrder(a, b) {
  return Number(a.period || 1) - Number(b.period || 1)
    || eventTime(a) - eventTime(b)
    || String(a.created_at || "").localeCompare(String(b.created_at || ""))
    || String(a.id || "").localeCompare(String(b.id || ""));
}

const normalizedName = (name) => String(name || "").trim().toLowerCase();

function findPlayer(ids, players, exactId, name) {
  if (exactId) return ids.includes(exactId) ? exactId : null;
  if (!normalizedName(name)) return null;
  const candidates = ids.filter((id) => id && normalizedName(players[id]?.name) === normalizedName(name));
  return candidates.length === 1 ? candidates[0] : null;
}

// Starting XI and bench are immutable match history; replay changes to build the current pitch.
export function currentMatchLineup(lineup, squad, events, side, swaps = [], beforeEvent = null) {
  const slots = Array.from({ length: 11 }, (_, index) => lineup?.starters?.[index] || null);
  const bench = [...(lineup?.substitutes || [])];
  const players = Object.fromEntries(squad.map((player) => [player.id, player]));
  const relevant = events.filter((event) => event.side === side && ["sub", "red"].includes(event.type));
  const changes = [...relevant, ...swaps.map((swap) => ({ ...swap, type: "position_swap" }))]
    .filter((event) => !beforeEvent || lineupEventOrder(event, beforeEvent) <= 0)
    .sort(lineupEventOrder);
  for (const event of changes) {
    if (event.type === "position_swap") {
      const first = slots.indexOf(event.first_player_id);
      const second = slots.indexOf(event.second_player_id);
      if (first >= 0 && second >= 0 && first !== second) [slots[first], slots[second]] = [slots[second], slots[first]];
    } else if (event.type === "sub") {
      const outgoing = findPlayer(slots, players, event.substitution_out_player_id, event.assist);
      const incoming = findPlayer(bench, players, event.player_id, event.player);
      if (!outgoing || !incoming) continue;
      slots[slots.indexOf(outgoing)] = incoming;
      bench.splice(bench.indexOf(incoming), 1);
    } else if (event.recipient_type !== "team_official") {
      const dismissed = findPlayer([...slots, ...bench], players, event.player_id, event.player);
      if (!dismissed) continue;
      const slot = slots.indexOf(dismissed);
      if (slot >= 0) slots[slot] = null;
      const reserve = bench.indexOf(dismissed);
      if (reserve >= 0) bench.splice(reserve, 1);
    }
  }
  return { slots, bench };
}

export function lineupTapAction(first, second, slots, bench) {
  if (!first || !second || first === second) return null;
  const firstOn = slots.includes(first), secondOn = slots.includes(second);
  if (firstOn && secondOn) return { type: "swap", first, second };
  if (firstOn && bench.includes(second)) return { type: "sub", outgoingId: first, incomingId: second };
  if (secondOn && bench.includes(first)) return { type: "sub", outgoingId: second, incomingId: first };
  return null;
}
