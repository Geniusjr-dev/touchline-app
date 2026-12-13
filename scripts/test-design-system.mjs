import assert from "node:assert/strict";
import { competitionHeaderColour, relativeLuminance } from "../lib/design-system.mjs";
for (const input of ["#FF421C", "#FFFFFF", "#E8B90C", "#4B125F", "#164B35", "#000000", null, "bad", "#ABCDEF"]) {
  const colour = competitionHeaderColour(input);
  assert.match(colour, /^#[0-9a-f]{6}$/i);
  assert.ok(1.05 / (relativeLuminance(colour) + 0.05) >= 5.5, `${input}: ${colour}`);
}
assert.equal(competitionHeaderColour("#164B35"), "#164b35");
assert.equal(competitionHeaderColour("invalid"), "#164b35");
console.log("Design system: competition header contrast checks passed.");
