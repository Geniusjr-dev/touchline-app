import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { currentMatchLineup } from "../lib/match-lineup-management.mjs";
import { recordedPlayerMatches, playerTotals } from "../lib/player-profile.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const page = read("../app/admin/match/[id]/page.jsx");
const db = read("../lib/db.js");
const sql = read("../supabase/042_card_corrections.sql");

const a = { id: "a", name: "Wrong player", team_id: "home-team" };
const b = { id: "b", name: "Correct player", team_id: "home-team" };
const c = { id: "c", name: "Reserve player", team_id: "home-team" };
const d = { id: "d", name: "Opponent", team_id: "away-team" };
const squad = [a, b, c, d];
const lineup = { starters: ["a", "b"], substitutes: ["c"] };
const match = { id: "match", home_id: "home-team", away_id: "away-team", status: "ft", home_score: 3, away_score: 2, locked_at: "2026-12-26T12:00:00Z" };
const red = {
  id: "card", match_id: match.id, type: "red", side: "home", player_id: a.id, player: a.name,
  card_type: "straight_red", recipient_type: "player", elapsed_seconds: 1200, period: 1, automatic_stats_applied: true,
};
const rows = [
  { match_id: match.id, team_id: match.home_id, player_id: a.id, role: "starter" },
  { match_id: match.id, team_id: match.home_id, player_id: b.id, role: "starter" },
  { match_id: match.id, team_id: match.home_id, player_id: c.id, role: "substitute" },
  { match_id: match.id, team_id: match.away_id, player_id: d.id, role: "starter" },
];
const replay = events => currentMatchLineup(lineup, squad, events, "home");
const totals = (p, events) => playerTotals(recordedPlayerMatches(p, [match], rows, events));
assert.equal(replay([red]).slots[0], null);
assert.equal(totals(a, [red]).redCards, 1);
const revised = { ...red, player_id: b.id, player: b.name };
assert.equal(replay([revised]).slots[0], "a");
assert.equal(replay([revised]).slots[1], null);
assert.equal(totals(a, [revised]).redCards, 0);
assert.equal(totals(b, [revised]).redCards, 1);
assert.equal(totals(b, [revised]).yellowCards, 0);
const yellow = { ...revised, type: "yellow", card_type: "yellow" };
assert.equal(replay([yellow]).slots[1], "b");
assert.equal(totals(b, [yellow]).redCards, 0);
assert.equal(totals(b, [yellow]).yellowCards, 1);
const benchCard = { ...red, player_id: c.id, player: c.name };
assert.equal(replay([benchCard]).slots[0], "a");
assert.equal(replay([benchCard]).bench.includes("c"), false);
assert.equal(totals(c, [benchCard]).redCards, 1);
assert.equal(totals(c, [benchCard]).appearances, 0);
const officialCard = { ...red, recipient_type: "team_official", player_id: null, player: null };
assert.equal(replay([officialCard]).slots[0], "a");
assert.equal(totals(a, [officialCard]).redCards, 0);
const otherTeam = { ...red, side: "away", player_id: d.id, player: d.name };
assert.equal(replay([otherTeam]).slots[0], "a");
assert.equal(totals(d, [otherTeam]).redCards, 1);
assert.equal(replay([]).slots[0], "a");
assert.equal(totals(a, []).redCards, 0);

// Exercise the actual API wrapper with a fake RPC transport.
const start = db.indexOf("export const correctMatchCard");
const end = db.indexOf("export const deleteMatchEvent", start);
assert.ok(start >= 0 && end > start);
const rpc = runInNewContext(db.slice(start, end).replace("export const", "const") + "\ncorrectMatchCard", {
  supabase: { rpc: (name, args) => JSON.parse(JSON.stringify({ name, args })) }
});
assert.deepEqual(rpc("card", "revise", { side: "home", cardType: "straight_red", recipientType: "player", playerId: "b" }), {
  name: "correct_match_card",
  args: { p_event_id: "card", p_action: "revise", p_side: "home", p_card_type: "straight_red", p_recipient_type: "player", p_player_id: "b", p_card_reason: null, p_player_name: null, p_player_number: null }
});
assert.equal(rpc("card", "reverse").args.p_action, "reverse");

// Both event logs expose the same permissions and calls.
assert.equal((page.match(/onReviseCard=\{openCardCorrection\}/g) || []).length, 2);
assert.equal((page.match(/onReverseCard=\{reverseCard\}/g) || []).length, 2);
assert.match(page, /const canCorrectCard = m.status === "ft" \? role === "admin" : canCorrect/);
assert.match(page, /correctMatchCard\(pending.event.id, "revise", details\)/);
assert.match(page, /window.confirm\(`Reverse the/);
assert.match(page, /correctMatchCard\(event.id, "reverse"\)/);
assert.match(page, /"event_player_attribution", "card_correction"\]\.includes\(pending.type\)/);
assert.match(page, /cardLocked=\{!canCorrectCard \|\| busy\}/);
assert.match(page, /Revise card/);
assert.match(page, /Reverse card/);

// Migration contracts: authorization, match lock, no score changes, audit and inverse card totals.
assert.match(sql, /public\.can_score_match\(v_match_id\)/);
assert.match(sql, /select \* into v_match from public.matches where id=v_match_id for update/);
assert.match(sql, /public\.is_org_admin\(v_match.organization_id\)/);
assert.match(sql, /v_match.status not in \('live','ht','et_live','et_ht'\)/);
assert.match(sql, /type in \('yellow','red'\) for update/);
assert.match(sql, /p.id=v_player_id and p.team_id=v_team_id/);
assert.match(sql, /v_old\.automatic_stats_applied/);
assert.match(sql, /v_old.type='yellow' or v_old.card_type='second_yellow'/);
assert.match(sql, /p_card_type in \('yellow','second_yellow'\)/);
for (const side of ["home", "away"]) for (const type of ["yellow", "red"]) {
  assert.ok(sql.includes(`${side}_${type}_cards=greatest(0,${side}_${type}_cards`));
  assert.ok(sql.includes(`- case when v_old.side='${side}' then v_old_${type} else 0 end`));
  assert.ok(sql.includes(`+ case when p_side='${side}' then v_new_${type} else 0 end`));
}
assert.match(sql, /delete from public.events where id=p_event_id/);
assert.match(sql, /'before',to_jsonb\(v_old\)/);
assert.match(sql, /'match.card.reversed' else 'match.card.revised'/);
assert.match(sql, /revoke all on function public.correct_match_card.*from public, anon/);
assert.match(sql, /grant execute on function public.correct_match_card.*to authenticated/);
assert.doesNotMatch(sql, /update public.matches|insert into public.events|home_score_after\s*=|away_score_after\s*=|home_total_shots\s*=|elapsed_seconds\s*=/i);
assert.match(sql, /commit;\s*$/);

console.log("Card corrections: recipient transfer, reversal, changed card type, bench and official cards, lineup restoration, player statistics, RPC and migration contracts passed.");
