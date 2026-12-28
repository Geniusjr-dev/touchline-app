import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { contrastRatio, contrastInk } from "../lib/design-system.mjs";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const css = read("app/globals.css");
const parse = (block, prefix) => Object.fromEntries(
  [...block.matchAll(new RegExp("--" + prefix + "-([\\w-]+):\\s*(#[\\da-fA-F]{6});", "g"))].map((match) => [match[1], match[2]])
);
const dark = parse(css.match(/\[data-admin-theme\] \{\s*--admin-page:[^}]+\}/)[0], "admin");
const light = { ...dark, ...parse(css.match(/\[data-admin-theme\]\[data-theme="light"\] \{[^}]+\}/)[0], "admin") };
let count = 0;
let minimum = Infinity;
function check(palette, fg, bg, label) {
  assert.ok(palette[fg] && palette[bg], label + " missing token");
  const ratio = contrastRatio(palette[fg], palette[bg]);
  assert.ok(ratio >= 4.5, `${label}: ${fg} on ${bg} gives ${ratio.toFixed(2)}:1`);
  minimum = Math.min(minimum, ratio);
  count++;
}
for (const [mode, palette] of Object.entries({ dark, light })) {
  for (const bg of ["page", "card", "inset", "secondary", "selected", "danger-bg", "warning-bg"]) {
    for (const fg of ["text", "dim", "accent", "danger", "warning", "info"]) check(palette, fg, bg, mode);
  }
  for (const [fg, bg] of [["primary-fg", "primary-bg"], ["on-danger", "danger-solid"], ["on-warning", "warning-solid"], ["on-pitch", "pitch"], ["on-pitch", "pitch-name"], ["on-pitch", "pitch-control"]]) check(palette, fg, bg, mode);
}
const competition = read("components/admin/CompetitionAdminWorkspace.module.css");
const coDark = parse(competition.match(/\.workspace, \.knockout \{[^}]+\}/)[0], "co");
const coLight = { ...coDark, ...parse(competition.match(/:global\(\[data-admin-theme\]\[data-theme="light"\]\) \.knockout \{[^}]+\}/)[0], "co") };
for (const [mode, p] of Object.entries({ coDark, coLight })) {
  for (const bg of ["surface", "inset", "secondary", "selected"]) {
    for (const fg of ["text", "muted", "accent", "danger", "warning"]) check(p, fg, bg, mode);
  }
  for (const [fg, bg] of [["primary-text", "primary"], ["danger", "danger-bg"], ["success", "success-bg"]]) check(p, fg, bg, mode);
}
for (const hex of ["#FFFFFF", "#111111", "#F5C518", "#E53935", "#2563EB", "#18A558", "#777777", "#FF0000", "#808000", "#00AA00", "#FF00FF", "#005B34"]) {
  assert.ok(contrastRatio(contrastInk(hex), hex) >= 4.5, "Club kit: " + hex);
}
assert.doesNotMatch(css, /\[data-admin-theme\][^\n]*\[style\*=/);
assert.match(css, /:is\(option, optgroup\)\s*\{\s*background-color: var\(--admin-choice-bg\);\s*color: var\(--admin-choice-ink\);/);
assert.match(css, /\.admin-edit-pitch\s*\{\s*--admin-choice-bg: var\(--admin-pitch-control\);\s*--admin-choice-ink: var\(--admin-on-pitch\);/);
assert.match(css, /:is\(button, input, select, textarea\):disabled\s*\{\s*opacity: 1 !important;/);
const match = read("app/admin/match/[id]/page.jsx");
assert.match(match, /background: "var\(--admin-pitch-name\)", color: "var\(--admin-on-pitch\)"/);
assert.match(match, /background: activeSelection === player.id \? "var\(--admin-selected\)" : "var\(--admin-inset, #161719\)", color: activeSelection === player.id \? "var\(--admin-accent\)"/);
assert.match(match, /<select className="admin-player-choice" value=\{outgoingId\}/);
assert.match(match, /<select className="admin-player-choice" value=\{incomingId\}/);
assert.match(match, /const finp = .*background: "var\(--admin-inset\)", color: "var\(--admin-text\)"/);
assert.match(read("components/admin/LineupPlayerActions.jsx"), /<select className="admin-player-choice" value=\{target\}/);
assert.match(read("app/admin/login/page.jsx"), /data-admin-theme data-theme=\{mode\}/);
assert.match(read("components/admin/AdminPortalShell.jsx"), /data-admin-theme data-theme=\{mode\}/);
console.log(`Admin contrast: ${count} paired text and surface checks passed (minimum ${minimum.toFixed(2)}:1); club colours, substitution controls, pitch labels, disabled states and dropdowns passed.`);
