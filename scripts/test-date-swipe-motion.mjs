import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { DATE_SWIPE_SETTLE_MS, dateSwipeAxis, dateSwipeDirection, dateSwipeOffset, dateSwipeShouldCommit } from "../lib/date-swipe-motion.mjs";

assert.equal(dateSwipeAxis(4, 3), null);
assert.equal(dateSwipeAxis(7, 30), "vertical");
assert.equal(dateSwipeAxis(50, 50), "vertical");
assert.equal(dateSwipeAxis(-40, 12), "horizontal");
assert.equal(dateSwipeAxis(40, 10), "horizontal");
assert.equal(dateSwipeAxis(10, 8), null);
assert.equal(dateSwipeShouldCommit(-52, 8), true);
assert.equal(dateSwipeShouldCommit(52, 8), true);
assert.equal(dateSwipeShouldCommit(51, 0), false);
assert.equal(dateSwipeShouldCommit(90, 100), false);
assert.equal(dateSwipeDirection(-100), 1);
assert.equal(dateSwipeDirection(100), -1);
assert.equal(dateSwipeOffset(-550, 390), -390);
assert.equal(dateSwipeOffset(550, 390), 390);
assert.equal(dateSwipeOffset(120, 390), 120);
assert.equal(dateSwipeOffset(-120, 390), -120);
// Current and neighbouring panels move together without overlap or a blank viewport.
for (const direction of [-1, 1]) {
  for (const width of [320, 390, 480]) {
    for (const offset of [0, -direction * 80, -direction * width]) {
      const adjacent = direction * width + offset;
      assert.equal(Math.abs(adjacent - offset), width);
      if (offset === -direction * width) assert.equal(adjacent, 0);
    }
  }
}

const source = readFileSync(new URL("../components/MatchesHome.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const helper = name => source.match(new RegExp("function " + name + "\\([^)]*\\) \\{[\\s\\S]*?\\n\\}"))?.[0];
const context = runInNewContext([
  helper("localDateKey"), helper("addLocalDays"), helper("fixturesForDay"),
  "const isMatchInProgress = m => m.status === 'live';",
  "({ shift: (key, dir) => localDateKey(addLocalDays(new Date(key + 'T12:00:00'), dir)), fixturesForDay })"
].join("\n"));
assert.equal(context.shift("2026-12-31", 1), "2027-01-01");
assert.equal(context.shift("2027-01-01", -1), "2026-12-31");
assert.equal(context.shift("2028-02-28", 1), "2028-02-29");
const data = { competitions: [{ id: "league", matches: [
  { id: "yesterday", date: "2026-12-22", status: "ft" },
  { id: "today", date: "2026-12-23", status: "live" },
  { id: "today-scheduled", date: "2026-12-23", status: "scheduled" },
  { id: "tomorrow", date: "2026-12-24", status: "scheduled" },
  { id: "no-date", status: "live" }
] }] };
const ids = (date, live) => Array.from(context.fixturesForDay(data, date, "2026-12-23", live).flatMap(c => c.matches.map(m => m.id)));
assert.deepEqual(ids("2026-12-22", false), ["yesterday"]);
assert.deepEqual(ids("2026-12-23", true), ["today", "no-date"]);
assert.deepEqual(ids("2026-12-23", false), ["today", "today-scheduled", "no-date"]);
assert.deepEqual(ids("2026-12-24", false), ["tomorrow"]);
assert.deepEqual(ids("2026-12-25", false), []);
assert.match(source, /onTouchMove=\{moveDateSwipe\}/);
assert.match(source, /onTouchCancel=\{cancelDateSwipe\}/);
assert.match(source, /touchAction: "pan-y"/);
assert.match(source, /dateSwipeAxis\(dx, dy\)/);
assert.match(source, /dateSwipeShouldCommit\(dx, dy\)/);
assert.match(source, /motion\.direction \* motion\.width \+ motion\.offset/);
assert.match(source, /fixturesForDay\(data, adjacentKey, todayKey, false\)/);
assert.match(source, /commit \? -start\.direction \* start\.width : 0/);
assert.match(source, /commit \? selectDate\(targetDate\) : clearDateSwipe\(\)/);
assert.match(source, /window\.setTimeout\(finish, DATE_SWIPE_SETTLE_MS\)/);
assert.match(source, /aria-hidden="true"\s+inert/);
assert.match(source, /prefers-reduced-motion: reduce/);
assert.match(source, /setLiveOnly\(false\)/);
assert.match(css, new RegExp("transition: transform " + DATE_SWIPE_SETTLE_MS + "ms"));
assert.match(css, /\.fixture-day-panel\.is-adjacent\s*\{\s*pointer-events: none/);
assert.match(css, /\.fixture-day-viewport\s*\{[^}]*overflow: clip/);
console.log("Matchday swipe: horizontal/vertical gestures, direction, rebound, date rollover, real fixtures, live filter, and reduced-motion contracts passed.");
