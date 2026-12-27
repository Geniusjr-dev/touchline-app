import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { lineupNumberError, eligibleCaptainId, currentMatchLineup } from "../lib/match-lineup-management.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const starters = Array.from({ length: 11 }, (_, i) => `starter-${i + 1}`);
const substitutes = ["reserve-1", "reserve-2", "reserve-3"];
const all = [...starters, ...substitutes];
const lineup = { starters, substitutes, formation: "4-3-3", captainId: starters[0], numbers: {} };
assert.equal(lineupNumberError(lineup), "");
assert.equal(lineupNumberError({ ...lineup, numbers: undefined }), "");
assert.equal(lineupNumberError({ ...lineup, numbers: Object.fromEntries(all.map(id => [id, ""])) }), "");
const partial = { ...lineup, numbers: { [starters[0]]: " 9 ", [starters[1]]: null, [substitutes[1]]: 21, [substitutes[2]]: " " } };
assert.equal(lineupNumberError(partial), "");
assert.equal(lineupNumberError({ ...partial, numbers: { ...partial.numbers, "unselected-player": 9 } }), "");
assert.equal(lineupNumberError({ ...partial, numbers: { ...partial.numbers, [starters[2]]: "09" } }) !== "", true);
assert.equal(lineupNumberError({ ...partial, numbers: { ...partial.numbers, [substitutes[0]]: "9" } }) !== "", true);
for (const bad of ["0", 0, "100", "1.5", "-3", "abc", "1e1", "Infinity", "001"]) {
  assert.match(lineupNumberError({ ...lineup, numbers: { [starters[0]]: bad } }), /1 to 99/);
}
assert.equal(lineupNumberError({ ...lineup, numbers: Object.fromEntries(all.map((id, i) => [id, i + 1])) }), "");

// Execute the actual save wrapper against a fake RPC transport.
const db = read("../lib/db.js");
const start = db.indexOf("export async function saveMatchLineup(");
const end = db.indexOf("export async function setLiveMatchCaptain(", start);
assert.ok(start >= 0 && end > start);
const calls = [];
const invalidations = [];
const save = runInNewContext(db.slice(start, end).replace("export async function", "async function") + "\nsaveMatchLineup", {
  lineupNumberError, eligibleCaptainId,
  supabase: { rpc: async (name, args) => { calls.push({ name, args: JSON.parse(JSON.stringify(args)) }); return { data: null, error: null }; } },
  matchCache: { invalidate: id => invalidations.push(id) }
});
await save("match", "team", lineup);
assert.equal(calls[0].name, "save_numbered_match_lineup_with_captain");
assert.deepEqual(calls[0].args.p_shirt_numbers, all.map(() => null));
assert.deepEqual(calls[0].args.p_starters, starters);
assert.deepEqual(calls[0].args.p_starter_slots, Array.from({ length: 11 }, (_, i) => i));
assert.deepEqual(calls[0].args.p_substitutes, substitutes);
assert.equal(calls[0].args.p_captain_id, starters[0]);
await save("match", "team", partial);
assert.deepEqual(calls[1].args.p_shirt_numbers, [9, ...Array(11).fill(null), 21, null]);
assert.deepEqual(invalidations, ["match", "match"]);
const rejected = await save("match", "team", { ...lineup, numbers: { [starters[0]]: "bad" } });
assert.ok(rejected.error);
assert.equal(calls.length, 2);
const dup = await save("match", "team", { ...lineup, numbers: { [starters[0]]: 9, [substitutes[0]]: "09" } });
assert.ok(dup.error);
assert.equal(calls.length, 2);

// Shirt numbers are not identities; player changes still work without them.
const players = all.map(id => ({ id, name: id, number: null }));
const sub = { id: "sub", type: "sub", side: "home", player_id: substitutes[0], substitution_out_player_id: starters[1], period: 1, elapsed_seconds: 500 };
const current = currentMatchLineup(lineup, players, [sub], "home");
assert.equal(current.slots[1], substitutes[0]);
assert.ok(!current.bench.includes(substitutes[0]));
assert.equal(eligibleCaptainId(current.slots, lineup.captainId), starters[0]);

const admin = read("../app/admin/match/[id]/page.jsx");
const rep = read("../app/team-rep/page.jsx");
const fields = read("../components/admin/LineupShirtNumbers.jsx");
assert.match(admin, /Shirt numbers are optional/);
assert.match(admin, /return lineupNumberError\(lineup\)/);
assert.match(rep, /const validation = lineupNumberError\(lineup\)/);
assert.match(rep, /<LineupShirtNumbers/);
assert.match(fields, /Match shirt numbers \(optional\)/);
assert.match(fields, /Leave any or all numbers blank/);
assert.match(fields, /<details/);
assert.doesNotMatch(fields, /\brequired\b/);
const sql = read("../supabase/043_optional_lineup_numbers.sql");
const old = read("../supabase/040_live_lineup_management.sql");
const rpcBody = text => text.slice(text.indexOf("create or replace function public.save_numbered_match_lineup("), text.indexOf("revoke all on function public.save_numbered_match_lineup("));
const startMarker = "  v_all_players := v_starters || v_substitutes;\n";
const endMarker = "\n  if exists (\n    select 1\n    from unnest(v_all_players)";
const outsideNumberValidation = text => {
  const body = rpcBody(text);
  const a = body.indexOf(startMarker) + startMarker.length;
  const b = body.indexOf(endMarker, a);
  assert.ok(a > startMarker.length && b > a);
  return body.slice(0, a) + body.slice(b);
};
assert.equal(outsideNumberValidation(sql), outsideNumberValidation(old), "Permissions, lineup locks, registrations, formation and inserts must remain byte-identical.");
assert.match(sql, /array_fill\(null::integer, array\[cardinality\(v_all_players\)\]\)/);
assert.match(sql, /cardinality\(v_numbers\) <> cardinality\(v_all_players\)/);
assert.match(sql, /n is not null and n not between 1 and 99/);
assert.match(sql, /count\(distinct n\).*<>.*count\(n\)/);
assert.match(sql, /v_numbers\[selected.ordinality::integer\]/);
assert.match(sql, /v_numbers\[cardinality\(v_starters\) \+ selected.ordinality::integer\]/);
assert.match(sql, /grant execute on function public.save_numbered_match_lineup\(uuid,uuid,text,uuid\[\],integer\[\],uuid\[\],integer\[\]\) to authenticated/);
assert.match(read("../supabase/041_match_captains.sql"), /perform public.save_numbered_match_lineup\(/);
console.log("Optional lineup numbers: blank, mixed, full, invalid and duplicate numbers; RPC alignment, captains, substitutions, both editors and unchanged database guards passed.");
