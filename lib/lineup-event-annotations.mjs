const normalize = value => String(value ?? "").trim().toLowerCase().replace(/\s+/g, " ");

function minuteLabel(event) {
  const raw = String(event.min ?? "").trim();
  const match = /^(\d+)['′]?(?:\+(\d+))?['′]?$/.exec(raw);
  if (match) return `${match[1]}′${match[2] ? `+${match[2]}` : ""}`;
  const minute = Number(event.displayMinute);
  return Number.isInteger(minute) && minute > 0 ? `${minute}′` : "";
}

// Attribute events by the recorded ID; fall back only to a unique name on
// the event's team for older events for which no player ID was recorded.
export function lineupEventAnnotations(events, lineup, side) {
  const players = [...(lineup?.starters || []), ...(lineup?.substitutes || [])];
  const roster = new Map(players.filter(player => player?.id).map(player => [player.id, player]));
  const annotations = new Map();
  function resolve(id, name) {
    if (id) return roster.has(id) ? id : null;
    const target = normalize(name);
    if (!target || ["unknown", "unknown player", "unknown scorer", "n/a", "na"].includes(target)) return null;
    const matches = [...roster.values()].filter(player => [player.name, player.displayName]
      .some(value => normalize(value) === target));
    return matches.length === 1 ? matches[0].id : null;
  }
  function add(id, collection, detail) {
    if (!id) return;
    if (!annotations.has(id)) annotations.set(id, { cards: [], substitutions: [] });
    annotations.get(id)[collection].push(detail);
  }

  for (const event of events || []) {
    if (event.side !== side) continue;
    const minute = minuteLabel(event);
    if (event.type === "yellow" || event.type === "red") {
      if (event.recipientType && event.recipientType !== "player") continue;
      const kind = event.type === "yellow" ? "yellow" : event.cardType === "second_yellow" ? "second_yellow" : "red";
      add(resolve(event.playerId, event.player), "cards", { kind, minute });
    } else if (event.type === "sub") {
      const incoming = resolve(event.playerId, event.player);
      const outgoing = resolve(event.substitutionOutPlayerId, event.assist);
      if (incoming && incoming === outgoing) continue;
      add(incoming, "substitutions", { direction: "in", minute });
      add(outgoing, "substitutions", { direction: "out", minute });
    }
  }
  return annotations;
}

export function lineupCardMarkers(cards = []) {
  const secondYellow = cards.some(card => card.kind === "second_yellow");
  const yellow = secondYellow || cards.some(card => card.kind === "yellow");
  const red = secondYellow || cards.some(card => card.kind === "red");
  const label = cards.map(card => {
    const name = card.kind === "second_yellow" ? "Second yellow, sent off" : card.kind === "red" ? "Red card" : "Yellow card";
    return card.minute ? `${name} at ${card.minute}` : name;
  }).join("; ");
  return { yellow, red, secondYellow, label };
}

export function lineupSubstitutionLabel(event) {
  const action = event.direction === "in" ? "Substituted on" : "Substituted off";
  return event.minute ? `${action} at ${event.minute}` : action;
}
