import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(new URL("../components/MatchCentre.jsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../app/globals.css", import.meta.url), "utf8");
const readHelper = name => {
  const match = source.match(new RegExp("function " + name + "\\(value\\) \\{[\\s\\S]*?\\n\\}"));
  assert.ok(match, name + " must exist");
  return match[0];
};
const parts = runInNewContext(readHelper("fotMobMinuteLabel") + "\n" + readHelper("eventMinuteParts") + "\neventMinuteParts");
for (const [input, base, added] of [
  ["15'", "15'", ""],
  ["45+3'", "45'", "+3"],
  ["45'+2", "45'", "+2"],
  ["90'+8", "90'", "+8"],
  ["90+11'", "90'", "+11"],
  ["90'+11", "90'", "+11"],
  ["90'+18", "90'", "+18"],
  ["120′+12", "120'", "+12"],
  ["70+11", "70'", "+11"],
  ["35'+5", "35'", "+5"],
  ["PEN", "PEN", ""],
  [null, "", ""],
]) {
  const result = parts(input);
  assert.equal(result.base, base, String(input));
  assert.equal(result.added, added, String(input));
}

const block = (start, end) => source.slice(source.indexOf(start), source.indexOf(end, source.indexOf(start) + start.length));
const row = block("function MatchEventRow(", "function Ev(");
const goal = block("function GoalEvent(", "function EventMinute(");
const minute = block("function EventMinute(", "function MatchEventRow(");
const events = block("function Ev(", "function rawEventSeconds(");
const commentary = block("function Commentary(", "function TableTab(");
assert.match(minute, /<span>\{base\}<\/span>/);
assert.match(minute, /\{added && <span className="tl-match-event-added"[^>]*>\{added\}<\/span>\}/);
assert.match(row, /away \? "right" : "left"/);
assert.match(row, /away \? <>\{content\}\{symbol\}\{label\}<\/> : <>\{label\}\{symbol\}\{content\}<\/>/);
assert.match(goal, /<MatchEventRow side=\{e\.side\} minute=\{e\.min\}/);
assert.match(events, /<MatchEventRow side=\{e\.side\} minute=\{e\.min\}/);
assert.match(events, /e\.type === "goal"\) return <GoalEvent/);
assert.match(events, /e\.type === "half" \|\| e\.type === "full"/);
assert.match(commentary, /className="tl-match-commentary-minute">\{fotMobMinuteLabel\(line\.m\)\}/);
assert.doesNotMatch(commentary, /<EventMinute/);
const fullMinute = runInNewContext(readHelper("fotMobMinuteLabel") + "\nfotMobMinuteLabel");
for (const [input, output] of [["90+11'", "90'+11"], ["90'+18", "90'+18"], ["45+7", "45'+7"], ["74'", "74'"], ["PEN", "PEN"]]) {
  assert.equal(fullMinute(input), output);
}
assert.match(commentary, /\.sort\(\(x, y\) => y\.sort - x\.sort\)/);
assert.match(source, /matchFactsTimeline\(m, d\.events\)/);

const rule = selector => css.match(new RegExp(selector.replace(/[.*+?^$${}()|[\]\\]/g, "\\$&") + "\\s*\\{([^}]+)\\}"))?.[1] || "";
assert.match(rule(".tl-match-event-row"), /grid-template-columns:\s*40px 22px minmax\(0, 1fr\)/);
assert.match(rule(".tl-match-event-row.is-away"), /grid-template-columns:\s*minmax\(0, 1fr\) 22px 40px/);
assert.match(rule(".tl-match-event-row"), /min-height:\s*58px/);
assert.match(rule(".tl-match-event-row"), /padding:\s*14px 0/);
assert.match(rule(".tl-match-event-minute"), /display:\s*grid/);
assert.match(rule(".tl-match-event-content"), /min-width:\s*0/);
assert.match(rule(".tl-match-commentary-row"), /grid-template-columns:\s*minmax\(0, 1fr\)/);
assert.match(rule(".tl-match-commentary-row"), /margin-bottom:\s*10px/);
assert.match(rule(".tl-match-commentary-minute"), /white-space:\s*nowrap/);
assert.match(rule(".tl-match-commentary-text"), /overflow-wrap:\s*anywhere/);
assert.match(rule(".tl-match-event-goal"), /flex-wrap:\s*wrap/);
assert.match(rule(".tl-match-event-score"), /white-space:\s*nowrap/);

console.log("Match event spacing: normal and added-time labels, home/away alignment, wrapped player names, score layout, commentary and event-order contracts passed.");
