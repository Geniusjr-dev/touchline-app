import { fixtureStages, knockoutRound, matchWinner } from "./tournament.mjs";

// Fixed, compact pixel geometry. Never stretch columns to fill a desktop viewport.
export const BRACKET = { cardWidth: 96, cardHeight: 88, gap: 26, rowGap: 14, padding: 8 };
const finished = (match) => ["ft", "awarded", "cancelled"].includes(match.status);

export function buildKnockoutLayout(matches) {
  const { cardWidth, cardHeight, gap, rowGap, padding } = BRACKET;
  const stages = fixtureStages(matches.filter((match) => knockoutRound(match.round)));
  // Configured editions have stable slot codes even if kickoff times are missing,
  // identical or rescheduled. Other tournaments keep the original chronological layout.
  const configured = matches.some(m=>m.knockoutSlot);
  if (configured) for (const stage of stages) stage.matches.sort((a,b)=>String(a.knockoutSlot).localeCompare(String(b.knockoutSlot)));
  const finals = stages.find(({ title }) => title === "Final")?.matches || [];
  const bronze = stages.find(({ title }) => title === "Bronze final")?.matches || [];
  const rounds = stages.filter(({ title }) => title !== "Final" && title !== "Bronze final");
  const middle = rounds.length;
  const count = middle * 2 + 1;
  const columns = Array.from({ length: count }, () => []);
  const links = [];
  let targets = finals.map((match, order) => ({ match, column: middle, side: null, order, label: "FINAL" }));
  columns[middle] = targets;

  for (let index = rounds.length - 1; index >= 0; index--) {
    const round = rounds[index];
    const remaining = targets.flatMap((target) => ["home", "away"].map((slot) => ({ target, slot })));
    // A known winner takes precedence over fixture ordering. Never connect a
    // completed match to an unrelated team (including abandoned fixtures).
    const feeds = round.matches.map((match) => {
      if (configured) {
        const map = {QF1:["SF1","home"],QF2:["SF1","away"],QF3:["SF2","home"],QF4:["SF2","away"],SF1:["F","home"],SF2:["F","away"]};
        const feed = map[match.knockoutSlot];
        const i = feed ? remaining.findIndex(({target,slot})=>target.match.knockoutSlot===feed[0] && slot===feed[1]) : -1;
        if(i>=0) return remaining.splice(i,1)[0];
      }
      const qualified = matchWinner(match);
      const candidates = qualified ? remaining.filter(({ target, slot }) => target.match[slot] === qualified) : [];
      if (candidates.length !== 1) return null;
      return remaining.splice(remaining.indexOf(candidates[0]), 1)[0];
    });
    const completeShape = targets.length * 2 === round.matches.length;
    const next = round.matches.map((match, position) => {
      const pending = completeShape && !matchWinner(match) && !finished(match);
      const free = pending ? remaining.findIndex(({ target, slot }) => !target.match[slot]) : -1;
      const feed = feeds[position] || (free < 0 ? null : remaining.splice(free, 1)[0]);
      const side = feed?.target.side ?? (feed ? (feed.slot === "home" ? -1 : 1) : position < Math.ceil(round.matches.length / 2) ? -1 : 1);
      const column = middle + side * (middle - index);
      const order = feed ? targets.indexOf(feed.target) * 2 + Number(feed.slot === "away") : targets.length * 2 + position;
      const entry = { match, column, side, order };
      columns[column].push(entry);
      if (feed) links.push({ from: entry, to: feed.target });
      return entry;
    });
    targets = next.sort((a, b) => a.order - b.order);
  }

  const pitch = cardHeight + rowGap;
  const centralSlots = Math.max(1, finals.length) + bronze.length;
  const height = Math.max(310, 2 * (cardHeight / 2 + 105),
    ...columns.filter((_, index) => index !== middle).map((entries) => entries.length * pitch + 2 * padding),
    2 * ((centralSlots - 1) * pitch + cardHeight / 2 + padding));
  const width = 2 * padding + count * cardWidth + (count - 1) * gap;
  const centerY = height / 2;
  const centerX = padding + middle * (cardWidth + gap) + cardWidth / 2;
  columns.forEach((entries, column) => {
    entries.sort((a, b) => a.order - b.order);
    entries.forEach((entry, index) => {
      entry.x = padding + column * (cardWidth + gap) + cardWidth / 2;
      entry.y = column === middle ? centerY + index * pitch : height * (index + 0.5) / entries.length;
    });
  });
  const bronzeEntries = bronze.map((match, index) => ({ match, x: centerX, y: centerY + (Math.max(1, finals.length) + index) * pitch, label: "BRONZE-FINAL" }));
  const paths = links.map(({ from, to }) => {
    const direction = Math.sign(to.x - from.x);
    const start = from.x + direction * cardWidth / 2;
    const end = to.x - direction * cardWidth / 2;
    const bend = (start + end) / 2;
    return { from: from.match.id, to: to.match.id, d: `M ${start} ${from.y} H ${bend} V ${to.y} H ${end}` };
  });
  return { width, height, centerX, centerY, entries: [...columns.flat(), ...bronzeEntries], paths,
    hasFinal: finals.length > 0, winner: finals.length === 1 ? matchWinner(finals[0]) : null };
}
