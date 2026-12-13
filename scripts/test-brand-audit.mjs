import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { contrastRatio, contrastInk } from '../lib/design-system.mjs';
// Read the actual exported palette; the source is a JSX provider, so extract its plain object.
const source = readFileSync(new URL('../lib/theme.jsx', import.meta.url), 'utf8');
const match = source.match(/export const THEMES = (\{[\s\S]*?\n\});/);
assert.ok(match);
const themes = runInNewContext(`(${match[1]})`);
const results = [];
for (const [mode, t] of Object.entries(themes)) {
  const surfaces = ['bg', 'card', 'pill', 'chip', 'nav'];
  for (const fg of ['text', 'dim', 'faint', 'accent', 'green', 'red', 'warningText', 'blue']) {
    for (const bg of surfaces) {
      const ratio = contrastRatio(t[fg], t[bg]);
      assert.ok(ratio >= 4.5, `${mode} ${fg}/${bg}: ${ratio.toFixed(2)}`);
      results.push({ mode, foreground: fg, background: bg, ratio: ratio.toFixed(2) });
    }
  }
  for (const fill of ['accent', 'green', 'red', 'yellow', 'win', 'loss', 'drawPill']) {
    const ink = contrastInk(t[fill]);
    assert.ok(contrastRatio(ink, t[fill]) >= 4.5, `${mode} ${fill} foreground`);
  }
  assert.ok(contrastRatio(t.navText, t.nav) >= 4.5);
}
for (let n = 0; n < 0x1000000; n += 7919) {
  const hex = `#${n.toString(16).padStart(6, '0')}`;
  assert.ok(contrastRatio(contrastInk(hex), hex) >= 4.5, hex);
}
console.log(`Brand audit: ${results.length} shared text/surface pairs, 14 fill pairs, navigation and 2,119 sampled colours checked.`);
if (process.argv.includes('--report')) console.table(results);
