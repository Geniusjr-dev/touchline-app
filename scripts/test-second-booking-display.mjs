import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../components/MatchCentre.jsx", import.meta.url), "utf8");
const ev = source.slice(source.indexOf("function Ev({ e, t })"), source.indexOf("function rawEventSeconds"));
const kind = ev.match(/const secondYellow = ([^;]+);/)?.[1];
const reason = ev.match(/const cardReason = ([^;]+);/)?.[1];
assert.ok(kind && reason);
const classify = e => runInNewContext(`const secondYellow = ${kind}; ({ secondYellow, reason: ${reason} })`, {
  e, CARD_REASON_PHRASES: { dissent: "dissent", serious_foul_play: "serious foul play" }
});
for (const side of ["home", "away"]) {
  for (const cardReason of [null, "dissent"]) {
    const second = classify({ type: "red", cardType: "second_yellow", side, cardReason });
    assert.equal(second.secondYellow, true);
    assert.equal(second.reason, null);
  }
  const yellow = classify({ type: "yellow", cardType: "yellow", side, cardReason: "dissent" });
  assert.equal(yellow.secondYellow, false);
  assert.equal(yellow.reason, "dissent");
  const red = classify({ type: "red", cardType: "straight_red", side, cardReason: "serious_foul_play" });
  assert.equal(red.secondYellow, false);
  assert.equal(red.reason, "serious foul play");
}
assert.equal(classify({ type: "red", cardType: null }).secondYellow, false);

const combined = ev.slice(ev.indexOf("const icon = secondYellow ?"), ev.indexOf(': e.type === "yellow" ?'));
assert.match(combined, /role="img" aria-label="Second yellow, sent off"/);
assert.match(combined, /left: 0, bottom: 0, width: 11, height: 15, background: t.yellow/);
assert.match(combined, /right: 0, top: 0, width: 11, height: 15, background: t.red/);
assert.match(combined, /width: 17, height: 18/);
assert.match(ev, /e.type === "yellow" \? <span[^\n]*background: t.yellow/);
assert.match(ev, /e.type === "red" \? <span[^\n]*background: t.red/);
assert.doesNotMatch(ev, /"Second booking"/);
assert.equal((ev.match(/\{icon\}/g) || []).length, 2, "Both sides must display the combined card.");
assert.match(ev, /hasKnownScorer\(e.player\)/);
assert.match(ev, /fotMobMinuteLabel\(e.min\)/);
assert.match(source, /if \(event.cardType === "second_yellow"\)/, "Commentary still describes the dismissal.");
console.log("Second booking display: overlapping yellow and red cards, no duplicate visible label, both teams, unchanged ordinary cards and commentary passed.");
