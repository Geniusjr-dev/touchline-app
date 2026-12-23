import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { lineupEventOrder } from "../lib/match-lineup-management.mjs";

const admin = readFileSync(new URL("../app/admin/match/[id]/page.jsx", import.meta.url), "utf8");
const sortExpressions = Array.from(admin.matchAll(/\[\.\.\.events\]\.sort\(([A-Za-z_$][\w$]*)\)/g), match => match[0]);
assert.equal(sortExpressions.length, 2, "Both regular and retrospective event logs must be tested.");

const events = [
  { id: "second-half", period: 2, elapsed_seconds: 46 * 60, created_at: "2026-12-22T10:06:00Z" },
  { id: "late-goal", period: 1, elapsed_seconds: 45 * 60 + 30, created_at: "2026-12-22T10:05:00Z" },
  { id: "first-goal", period: 1, minute: 15, created_at: "2026-12-22T09:30:00Z" },
  { id: "first-card", period: 1, minute: 15, created_at: "2026-12-22T09:29:00Z" },
];

for (const expression of sortExpressions) {
  // Execute the actual render expressions, even when no events exist.
  assert.equal(runInNewContext(expression, { events: [], lineupEventOrder }).length, 0);
  assert.deepEqual(
    Array.from(runInNewContext(expression, { events, lineupEventOrder }), event => event.id),
    ["first-card", "first-goal", "late-goal", "second-half"]
  );
}
assert.equal(events[0].id, "second-half", "Rendering must not mutate recorded events.");
assert.match(admin, /import\s*\{[^}]*\blineupEventOrder\b[^}]*\}\s*from\s*["']@\/lib\/match-lineup-management\.mjs["']/);
assert.doesNotMatch(admin, /\beventOrder\b/, "Do not reference the removed event comparator.");
console.log("Admin match render: both event logs resolve their sorter with empty and populated events, in chronological order.");
