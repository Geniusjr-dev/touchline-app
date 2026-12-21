import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import { isMatchInProgress, isMatchComplete } from "../lib/shootout-phase.mjs";

const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const home = read("components/MatchesHome.jsx");
const expression = home.match(/const boardSections = ([\s\S]*?);/)[1];
const match = { home: "a", away: "b", hs: 1, as: 1, competitionType: "tournament", round: "Quarter-final" };
const rows = [
  { ...match, id: "scheduled", status: "scheduled" },
  { ...match, id: "live", status: "live" },
  { ...match, id: "half-time", status: "ht" },
  { ...match, id: "pending-penalties", status: "ft" },
  { ...match, id: "live-penalties", status: "ft", liveShootout: { firstSide: "home", kicks: [] } },
  { ...match, id: "finished-penalties", status: "ft", shootout: { home: 5, away: 4 } },
  { ...match, id: "finished", status: "ft", hs: 2 },
  { ...match, id: "postponed", status: "postponed" },
  { ...match, id: "cancelled", status: "cancelled" },
  { ...match, id: "abandoned", status: "ft", abandoned: true },
  { ...match, id: "awarded", status: "awarded", hs: 2 },
];
const sections = runInNewContext(expression, { todayKey: "today", selectedDate: "today", liveOnly: false, isMatchInProgress, isMatchComplete });
assert.equal(sections.map(s => s.key).join(","), "live,fixtures,results");
for (const row of rows) assert.equal(sections.filter(s => s.include(row)).length, 1, row.id);
assert.equal(rows.filter(sections[0].include).map(row => row.id).join(","), "live,half-time,pending-penalties,live-penalties");
assert.equal(rows.filter(sections[2].include).map(row => row.id).join(","), "finished-penalties,finished,abandoned,awarded");
for (const [date, liveOnly] of [["yesterday", false], ["today", true]]) {
  const filtered = runInNewContext(expression, { todayKey: "today", selectedDate: date, liveOnly, isMatchInProgress, isMatchComplete });
  assert.equal(filtered.length, 1);
  assert.ok(rows.every(filtered[0].include));
}
const css = read("app/globals.css");
const luminance = hex => {
  const rgb = hex.match(/[0-9A-F]{2}/gi).map(part => parseInt(part, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
};
const contrast = (a, b) => (Math.max(luminance(a), luminance(b)) + .05) / (Math.min(luminance(a), luminance(b)) + .05);
const liveColors = [...css.matchAll(/--tl-live-text: (#[0-9A-F]{6});/g)].map(m => m[1]);
const cards = [...css.matchAll(/--tl-color-card: (#[0-9A-F]{6});/g)].map(m => m[1]);
assert.equal(liveColors.length, 2);
assert.equal(cards.length, 2);
liveColors.forEach((color, i) => assert.ok(contrast(color, cards[i]) >= 4.5));
assert.ok(contrast("#16452E", "#FFFFFF") >= 4.5);
assert.match(css, /font-variant-numeric: tabular-nums/);
assert.match(css, /prefers-reduced-motion/);
assert.match(read("components/ui.jsx"), /tl-live-dot/);
assert.match(read("components/ui.jsx"), /chip\("PPD", "Postponed"\)/);
assert.match(read("app/layout.jsx"), /Live grassroots football scores/);
assert.match(read("public/touchline-launch-icon.svg"), /<svg/);
const share = readFileSync(new URL("../public/touchline-share.png", import.meta.url));
assert.equal(share.readUInt32BE(16), 1200);
assert.equal(share.readUInt32BE(20), 630);
assert.ok(readFileSync(new URL("../public/fonts/touchline-barlow-condensed-700.ttf", import.meta.url)).length > 10000);
console.log("Launch polish: fixture sections, penalty states, colour contrast, motion, typography and brand assets passed.");
