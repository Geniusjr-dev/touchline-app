import assert from "node:assert/strict";
import { BRACKET, buildKnockoutLayout } from "../lib/knockout-layout.mjs";
import { shootoutLoser } from "../lib/tournament.mjs";
import { createCentreCache } from "../lib/centre-cache.mjs";

const stage = (n) => n === 2 ? "Final" : n === 4 ? "Semi-finals" : n === 8 ? "Quarter-finals" : `Round of ${n}`;
function bracket(n, completed = true, bronze = false) {
  const matches = [];
  let teams = Array.from({ length: n }, (_, i) => `team${i}`);
  for (let size = n; size >= 2; size /= 2) {
    const next = [];
    for (let i = 0; i < size; i += 2) {
      const home = teams[i], away = teams[i + 1];
      matches.push({ id: `${size}:${i}`, round: stage(size), status: completed ? "ft" : "scheduled", home, away, hs: 1, as: 0 });
      next.push(completed ? home : null);
    }
    teams = next;
  }
  if (bronze) matches.push({ id: "bronze", round: "Third place", status: "scheduled", home: null, away: null });
  return matches;
}
function checkGeometry(layout) {
  const { cardWidth: w, cardHeight: h } = BRACKET;
  for (const e of layout.entries) {
    assert.ok(e.x - w / 2 >= 0 && e.x + w / 2 <= layout.width);
    assert.ok(e.y - h / 2 >= 0 && e.y + h / 2 <= layout.height);
    for (const other of layout.entries) {
      if (e === other) continue;
      assert.ok(Math.abs(e.x - other.x) >= w || Math.abs(e.y - other.y) >= h, `Overlapping cards ${e.match.id}/${other.match.id}`);
    }
  }
  for (const path of layout.paths) {
    const from = layout.entries.find((e) => e.match.id === path.from);
    const to = layout.entries.find((e) => e.match.id === path.to);
    const direction = Math.sign(to.x - from.x);
    assert.ok(path.d.startsWith(`M ${from.x + direction * w / 2} ${from.y}`));
    assert.ok(path.d.endsWith(`H ${to.x - direction * w / 2}`));
  }
}
for (const n of [2, 4, 8, 16, 32, 64]) {
  for (const completed of [true, false]) {
    for (const bronze of [false, true]) {
      const data = bracket(n, completed, bronze);
      const original = JSON.stringify(data);
      const layout = buildKnockoutLayout(data);
      assert.equal(JSON.stringify(data), original, "layout must not change results");
      assert.equal(layout.entries.length, n - 1 + Number(bronze));
      assert.equal(layout.paths.length, n - 2);
      assert.equal(layout.winner, completed ? "team0" : null);
      const final = layout.entries.find((entry) => entry.label === "FINAL");
      assert.equal(final.x, layout.centerX);
      assert.equal(final.y, layout.centerY);
      if (bronze) {
        const third = layout.entries.find((entry) => entry.label === "BRONZE-FINAL");
        assert.equal(third.x, final.x);
        assert.ok(third.y > final.y);
      }
      checkGeometry(layout);
    }
  }
}
const incomplete = buildKnockoutLayout(bracket(8).filter((match) => match.round !== "Final"));
assert.equal(incomplete.hasFinal, false);
assert.equal(incomplete.winner, null);
assert.equal(incomplete.entries.length, 6);
checkGeometry(incomplete);
const irregular = buildKnockoutLayout(bracket(8).filter((match) => match.id !== "8:2"));
checkGeometry(irregular);
assert.equal(buildKnockoutLayout([{ id: "group", round: "Group A" }]).entries.length, 0);
const pens = { id: "pen", round: "Final", home: "A", away: "B", hs: 2, as: 2, status: "ft", shootout: { home: 3, away: 4 } };
assert.equal(buildKnockoutLayout([pens]).winner, "B");
assert.equal(shootoutLoser(pens), "A");
assert.equal(shootoutLoser({ ...pens, hs: 3, shootout: null }), null);
let calls = 0;
const cache = createCentreCache(async () => ({ version: ++calls }), 0);
assert.equal(cache.peek("competition"), null);
assert.equal((await cache.read("competition")).version, 1);
assert.equal(cache.peek("competition"), null);
assert.equal(cache.peek("competition", { allowStale: true }).version, 1);
const results = await Promise.all([cache.read("competition"), cache.read("competition")]);
assert.equal(results[0].version, 2);
assert.equal(results[1].version, 2);
assert.equal((await cache.read("competition", { force: true })).version, 3);
console.log("Knockout geometry, results and cache: all checks passed (2 to 64 teams).");
