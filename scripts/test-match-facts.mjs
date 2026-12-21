import assert from "node:assert/strict";
import fs from "node:fs";
import { matchFactsSections, matchFactsTimeline, matchFactsShootoutKicks } from "../lib/match-facts.mjs";

const match = {
  home: "h", away: "a", hs: 1, as: 1,
  competitionType: "tournament", groupNumber: 0, round: "Quarter-final",
  matchDurationMinutes: 60, current_period: 2,
};
const event = (id, period, seconds, type = "goal", side = "home") => ({
  id, period, elapsedSeconds: seconds, m: period * 100000 + seconds, type, side,
});
const early = event("early", 1, 300, "yellow");
const added = event("added", 1, 1860, "goal", "home");
const second = event("second", 2, 1801, "yellow");
const equaliser = event("equaliser", 2, 3550, "goal", "away");
const lateCard = event("late-card", 2, 3550, "yellow", "away");
const events = [early, added, second, equaliser, lateCard];
const ids = (m, e = events) => matchFactsTimeline(m, e).map(x => x.id);
const live = { ...match, status: "live" };
const pending = { ...match, status: "ft" };
const shootout = { ...pending, liveShootout: { firstSide: "home", kicks: [true, false] } };
const complete = { ...shootout, shootout: { home: 6, away: 5 } };
const normalComplete = { ...match, status: "ft", hs: 2 };
const half = "facts-half-time";
const end = "facts-end-of-play";

for (const status of ["scheduled", "postponed", "cancelled"]) {
  assert.deepEqual(matchFactsSections({ ...match, status }), ["information"]);
}
assert.deepEqual(matchFactsSections(live), ["timeline", "information"]);
assert.deepEqual(matchFactsSections({ ...live, status: "ht" }), ["timeline", "information"]);
assert.deepEqual(matchFactsSections(normalComplete), ["timeline", "information"]);
assert.deepEqual(matchFactsSections(pending), ["shootout", "timeline", "information"]);
assert.deepEqual(matchFactsSections(shootout), ["shootout", "timeline", "information"]);
assert.deepEqual(matchFactsSections(complete), ["timeline", "shootout", "information"]);
assert.deepEqual(matchFactsSections({ ...pending, groupNumber: 1 }), ["timeline", "information"]);
assert.deepEqual(ids(live), ["late-card", "equaliser", "second", half, "added", "early"]);
assert.deepEqual(ids({ ...live, status: "ht", current_period: 1 }, [early, added]), [half, "added", "early"]);
assert.deepEqual(ids({ ...live, current_period: 1 }, [early]), ["early"]);
assert.deepEqual(ids({ ...live, current_period: 1 }, []), []);
assert.deepEqual(ids(normalComplete), ["early", "added", half, "second", "equaliser", "late-card", end]);
assert.deepEqual(ids(pending), [end, "late-card", "equaliser", "second", half, "added", "early"]);
assert.deepEqual(ids(shootout), ids(pending));
assert.deepEqual(ids(complete), ids(normalComplete));
assert.equal(matchFactsTimeline(pending)[0].label, "NT");
assert.equal(matchFactsTimeline(pending, events)[0].label, "NT");
assert.equal(matchFactsTimeline(normalComplete, events).at(-1).label, "FT");
assert.equal(matchFactsTimeline({ ...complete, current_period: 4 }, events).at(-1).label, "AET");
assert.equal(matchFactsTimeline(normalComplete, events).find(x => x.type === "half").score, "1 - 0");
assert.equal(matchFactsTimeline(complete, events).at(-1).score, "1 - 1");
const explicit = [...events, event("recorded-ht", 1, 1860, "half"), event("recorded-ft", 2, 3600, "full")];
const explicitResult = matchFactsTimeline(complete, explicit);
assert.equal(explicitResult.filter(e => e.type === "half").length, 1);
assert.equal(explicitResult.filter(e => e.type === "full").length, 1);
assert.equal(explicitResult[2].id, "recorded-ht");
assert.equal(explicitResult[2].score, "1 - 0");
assert.equal(explicitResult.at(-1).id, "recorded-ft");
assert.equal(explicitResult.at(-1).label, "NT");
assert.deepEqual(events.map(x => x.id), ["early", "added", "second", "equaliser", "late-card"]);
const kicks = [{ number: 1, side: "home" }, { number: 1, side: "away" }];
assert.deepEqual(matchFactsShootoutKicks(shootout, kicks), [...kicks].reverse());
assert.deepEqual(matchFactsShootoutKicks(complete, kicks), kicks);
assert.equal(kicks[0].side, "home");
const source = fs.readFileSync(new URL("../components/MatchCentre.jsx", import.meta.url), "utf8");
assert.match(source, /const sections = matchFactsSections\(m\)/);
assert.match(source, /sections\.map/);
assert.match(source, /const sorted = sections\.includes\("timeline"\) && d \? matchFactsTimeline\(m, d\.events\) : \[\]/);
assert.match(source, /<MatchInformation key=\{section\} t=\{t\} m=\{m\} separated=\{hasVisibleAction\}/);
assert.match(source, /const hasVisibleAction = sorted\.length > 0 \|\| sections\.includes\("shootout"\)/);
assert.match(source, /return separated \? <div style=\{\{ display: "flow-root", paddingTop: 16 \}\}>\{cards\}<\/div> : cards/);
assert.match(source, /function MatchInformation[\s\S]*?\{m\.venueName[\s\S]*?matchDateLabel\(m\.date, m\.time\)/);
assert.match(source, /<Ev key=\{e\.id/);
console.log("Match Facts: preview unchanged, live newest-first, final oldest-first, chronological milestones, shootout lifecycle metadata placement and conditional information spacing passed.");
