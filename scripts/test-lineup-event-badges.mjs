import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { lineupEventAnnotations, lineupCardMarkers, lineupSubstitutionLabel } from "../lib/lineup-event-annotations.mjs";

const keeper = { id: "keeper", name: "John Keeper", number: null };
const wrong = { id: "wrong", name: "Wrong Name", displayName: "Wrong" };
const correct = { id: "correct", name: "Correct Name", displayName: "Correct" };
const bench = { id: "bench", name: "Bench Player", displayName: "Bench" };
const twinA = { id: "twin-a", name: "Same Name" };
const twinB = { id: "twin-b", name: "Same Name" };
const other = { id: "away", name: "Correct Name" };
const lineup = { starters: [keeper, wrong, correct, twinA], substitutes: [bench, twinB] };
const otherLineup = { starters: [other], substitutes: [] };
const events = [
  { id: "y", type: "yellow", side: "home", playerId: correct.id, player: wrong.name, min: "17'" },
  { id: "r", type: "red", side: "home", playerId: wrong.id, min: "45+2'", cardType: "straight_red" },
  { id: "s", type: "sub", side: "home", playerId: bench.id, player: "wrong text", substitutionOutPlayerId: correct.id, assist: "wrong text", min: "66'" },
  { id: "s2", type: "sub", side: "home", player: keeper.name, substitutionOutPlayerId: bench.id, min: "90+11'" },
  { id: "y2", type: "red", side: "home", player: "Correct", cardType: "second_yellow", min: "78'" },
  { id: "unknown", type: "yellow", side: "home", player: "Unknown player" },
  { id: "unknown-id", type: "yellow", side: "home", playerId: "not-in-lineup", player: keeper.name },
  { id: "ambiguous", type: "red", side: "home", player: "Same Name" },
  { id: "staff", type: "red", side: "home", recipientType: "team_official", playerId: keeper.id, player: keeper.name },
  { id: "away-y", type: "yellow", side: "away", player: "Correct Name", min: "22'" },
  { id: "goal", type: "goal", side: "home", playerId: keeper.id, min: "12'" },
];
const home = lineupEventAnnotations(events, lineup, "home");
const away = lineupEventAnnotations(events, otherLineup, "away");
assert.deepEqual(home.get(correct.id).cards, [{ kind: "yellow", minute: "17′" }, { kind: "second_yellow", minute: "78′" }]);
assert.deepEqual(home.get(wrong.id).cards, [{ kind: "red", minute: "45′+2" }]);
assert.deepEqual(home.get(correct.id).substitutions, [{ direction: "out", minute: "66′" }]);
assert.deepEqual(home.get(bench.id).substitutions, [{ direction: "in", minute: "66′" }, { direction: "out", minute: "90′+11" }]);
assert.deepEqual(home.get(keeper.id).cards, []);
assert.deepEqual(home.get(keeper.id).substitutions, [{ direction: "in", minute: "90′+11" }]);
assert.equal(home.has(twinA.id), false);
assert.equal(home.has(twinB.id), false);
assert.equal(home.has(other.id), false);
assert.deepEqual(away.get(other.id).cards, [{ kind: "yellow", minute: "22′" }]);
assert.deepEqual(lineupCardMarkers(home.get(correct.id).cards), { yellow: true, red: true, secondYellow: true, label: "Yellow card at 17′; Second yellow, sent off at 78′" });
assert.deepEqual(lineupCardMarkers(home.get(wrong.id).cards), { yellow: false, red: true, secondYellow: false, label: "Red card at 45′+2" });
assert.deepEqual(lineupCardMarkers([]), { yellow: false, red: false, secondYellow: false, label: "" });
assert.equal(lineupSubstitutionLabel(home.get(bench.id).substitutions[0]), "Substituted on at 66′");
assert.equal(lineupSubstitutionLabel(home.get(bench.id).substitutions[1]), "Substituted off at 90′+11");
assert.equal(lineupSubstitutionLabel({ direction: "out", minute: "" }), "Substituted off");
assert.deepEqual(lineupEventAnnotations([{ type: "sub", side: "home", player: " bench player ", assist: "JOHN   KEEPER", displayMinute: 51 }], lineup, "home").get(keeper.id).substitutions, [{ direction: "out", minute: "51′" }]);
assert.equal(lineupEventAnnotations([{ type: "sub", side: "home", playerId: wrong.id, substitutionOutPlayerId: wrong.id }], lineup, "home").size, 0);

// Live card corrections replace the marker on the previous recipient; reversals remove it.
const corrected = events.map(event => event.id === "r" ? { ...event, playerId: keeper.id, player: keeper.name } : event);
assert.equal(lineupEventAnnotations(corrected, lineup, "home").has(wrong.id), false);
assert.deepEqual(lineupEventAnnotations(corrected, lineup, "home").get(keeper.id).cards, [{ kind: "red", minute: "45′+2" }]);
assert.deepEqual(lineupEventAnnotations(corrected.filter(event => event.id !== "r"), lineup, "home").get(keeper.id).cards, []);
assert.equal(lineupEventAnnotations([], lineup, "home").size, 0);
assert.equal(lineupEventAnnotations(events, {}, "home").size, 0);

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const match = read("../components/MatchCentre.jsx");
const css = read("../components/MatchLineup.module.css");
const db = read("../lib/db.js");
assert.match(db, /playerId: e.player_id/);
assert.match(db, /substitutionOutPlayerId: e.substitution_out_player_id/);
assert.match(db, /cardType: e.card_type/);
assert.match(match, /lineupEventAnnotations\(events, homeLineup, "home"\)/);
assert.match(match, /lineupEventAnnotations\(events, awayLineup, "away"\)/);
assert.match(match, /annotation=\{homeAnnotations.get\(player.id\)\}/);
assert.match(match, /annotation=\{awayAnnotations.get\(player.id\)\}/);
assert.match(match, /annotations=\{homeAnnotations\}/);
assert.match(match, /annotations=\{awayAnnotations\}/);
assert.match(match, /<LineupCardBadges cards=\{annotation\?\.cards\}/);
assert.match(match, /<PitchSubstitutionBadges substitutions=\{annotation\?\.substitutions\}/);
assert.match(match, /<BenchSubstitutionBadges substitutions=\{annotations\?\.get\(player.id\)\?\.substitutions\}/);
assert.match(match, /<LineupCardBadges cards=\{annotations\?\.get\(player.id\)\?\.cards\}/);
assert.match(match, /<LineupEventBadges player=\{player\} side=\{side\} events=\{events\}/);
assert.match(match, /<CaptainBadge/);
assert.match(match, /aria-label=\{lineupSubstitutionLabel\(event\)\}/);
assert.match(css, /\.cardBadges\[data-second-yellow="true"\]/);
assert.match(css, /\.substitutionArrow\[data-direction="out"\]/);
assert.match(css, /\.player\[data-top-edge="true"\] \.substitutionMinute/);
assert.match(css, /\.benchSubstitutions/);
console.log("Lineup badges: cards, second yellows, substitution minutes and direction, same-name and team guards, live corrections and existing badge coexistence passed.");
