import assert from "node:assert/strict";
import { adminMatchPath, adminMatchStages, competitionMatchesPath, editionGroups, matchReturnPath, LEGACY_EDITION } from "../lib/admin-match-navigation.mjs";

const comp = "013f3c6e-4aa1-486f-a0f9-1d031265655e";
const e25 = "10000000-0000-4000-8000-000000000001";
const e26 = "10000000-0000-4000-8000-000000000002";
const e27 = "10000000-0000-4000-8000-000000000003";
const e28 = "10000000-0000-4000-8000-000000000004";
const editions = [{ id: e25, label: "2025" }, { id: e26, label: "2025/2026" }, { id: e27, label: "2026/2027" }, { id: e28, label: "2027/2028" }];
const fixtures = [
  { id: "old", edition_id: e25 },
  { id: "prior", edition_id: e26 },
  { id: "qf", edition_id: e27, match_round: "Quarterfinal", match_date: "2027-01-01", kickoff: "08:00" },
  { id: "g2", edition_id: e27, match_round: "Group Stage", group_number: 1, match_date: "2026-12-27", kickoff: "10:00" },
  { id: "g1", edition_id: e27, match_round: "Group Stage", group_number: 3, match_date: "2026-12-26", kickoff: "08:00" },
  { id: "f", edition_id: e27, match_round: "Final", match_date: "2027-01-03", kickoff: "15:30" },
  { id: "tp", edition_id: e27, match_round: "Third place", match_date: "2027-01-03", kickoff: "08:00" },
  { id: "sf", edition_id: e27, match_round: "Semifinal", match_date: "2027-01-02", kickoff: "10:00" },
  { id: "legacy", edition_id: null },
];
const groups = editionGroups(editions, fixtures);
assert.deepEqual(groups.map(x => x.id), [e28, e27, e26, e25, LEGACY_EDITION]);
assert.equal(groups.find(x => x.id === e27).matches.length, 6);
assert.equal(groups.find(x => x.id === e25).matches.length, 1);
assert.equal(groups.flatMap(x => x.matches).length, fixtures.length);
assert.deepEqual(editionGroups(editions, [fixtures[2]], "Unassigned season", false).map(x => x.id), [e27]);
const stages = adminMatchStages(groups.find(x => x.id === e27).matches);
assert.deepEqual(stages.map(x => x.title), ["Group stage", "Quarter-finals", "Semi-finals", "Bronze final", "Final"]);
assert.deepEqual(stages[0].matches.map(x => x.id), ["g1", "g2"]);
for (const edition of [e25, e26, e27, LEGACY_EDITION]) {
  const path = competitionMatchesPath(comp, edition);
  for (const edit of [true, false]) {
    const url = new URL(adminMatchPath("game", path, edit), "https://touchline.example");
    assert.equal(url.pathname, edit ? "/admin/matches/game" : "/admin/match/game");
    assert.equal(matchReturnPath(null, url.searchParams.get("returnTo")), path);
  }
  assert.equal(matchReturnPath({ competition_id: comp, edition_id: edition === LEGACY_EDITION ? null : edition, competition: { competition_type: "tournament" } }), path);
}
assert.equal(matchReturnPath(null, "https://evil.example"), "/admin/matches");
assert.equal(matchReturnPath(null, `/admin/matches/competition/${comp}?edition=bad`), "/admin/matches");
assert.equal(matchReturnPath(null, `/admin/matches/competition/${comp}?edition=${e27}&extra=x`), "/admin/matches");
assert.equal(matchReturnPath({ competition_id: comp, competition: { competition_type: "league" } }), competitionMatchesPath(comp));
assert.equal(matchReturnPath({ competition_id: null }), "/admin/matches/competition/unassigned");
console.log("Admin season isolation, stage ordering, edit/open return navigation and safe links: all checks passed.");
