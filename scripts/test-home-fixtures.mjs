import assert from "node:assert/strict";
import { competitionLabel, shortBowmarieName } from "../lib/competition-name.mjs";
import { compactEditionLabel, competitionPagePath, dailyFixtureGroups, homeFixtureSections, shortStageLabel } from "../lib/home-fixtures.mjs";

assert.equal(competitionLabel("Bowmarie Community Gala"), "Bowmarie Gala");
assert.equal(shortBowmarieName("Another Community Gala"), "Another Community Gala");
assert.equal(competitionLabel("Ijon Memorial Championship"), "IMEC");
assert.equal(compactEditionLabel("2026/2027"), "2026/27");
assert.equal(compactEditionLabel("2026"), "2026");
assert.equal(shortStageLabel("Quarter-finals"), "QF");
const competition = { id: "bowmarie", name: "Bowmarie Gala", sub: "2026", competitionType: "tournament", editionLabels: { e1: "2025", e2: "2026" }, matches: [
  { id: "a", editionId: "e2", round: "Group Stage", groupNumber: 3, time: "15:30" },
  { id: "b", editionId: "e2", round: "Group Stage", groupNumber: 4, time: "07:30" },
  { id: "c", editionId: "e1", round: "Group Stage", groupNumber: 1, time: "08:00" },
  { id: "d", editionId: "e2", round: "Quarterfinal", time: "10:00" },
  { id: "e", editionId: null, round: "Group Stage", groupNumber: 2, time: "09:00" },
] };
const sections = homeFixtureSections(competition);
assert.equal(sections.length, 4);
assert.equal(sections[0].sub, "2026");
assert.equal(sections[1].sub, "2025");
assert.equal(sections[2].stage, "Quarter-finals");
assert.equal(competitionPagePath(sections[0]), "/league/bowmarie?edition=e2");
assert.equal(competitionPagePath(sections[1]), "/league/bowmarie?edition=e1");
assert.equal(competitionPagePath(sections[3]), "/league/bowmarie?edition=legacy");
assert.equal(competitionPagePath({ id: "league", competitionType: "league" }), "/league/league");
assert.equal(competitionPagePath({ id: "friendly", competitionType: "friendly" }), null);
assert.equal(competitionPagePath({ id: "_none", competitionType: "tournament" }), null);
assert.deepEqual(dailyFixtureGroups(sections[0].matches).map((g) => g.group), [4, 3]);
assert.deepEqual(dailyFixtureGroups([{groupNumber: 1, time: "15:30"}, {groupNumber: 1, time: "07:30"}, {groupNumber: 1}])[0].matches.map(m => m.time), ["07:30", "15:30", undefined]);
console.log("Home fixture grouping, display labels, season routing and kickoff ordering: all checks passed.");
