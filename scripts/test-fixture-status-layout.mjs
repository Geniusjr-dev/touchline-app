import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const home = read('components/MatchesHome.jsx').split('function MatchRow(')[1].split('function Group(')[0];
const shared = read('components/CompetitionFixtureRow.jsx');
for (const [source, middle] of [[home, 'fixture-match-time'], [shared, 'tl-fixture-middle']]) {
  assert.equal((source.match(/<StatusChip\b/g) || []).length, 1);
  assert.match(source, /className="fixture-status-slot[^"\n]*"><StatusChip/);
  assert.ok(source.indexOf('fixture-status-slot') < source.indexOf(middle));
  assert.doesNotMatch(source, /\.shootout &&[^\n]*>PEN</);
}
const ui = read('components/ui.jsx');
for (const label of ['FT', 'HT', 'ET HT', 'AWD', 'PPD', 'CANC', 'ABN', 'PEN']) assert.ok(ui.includes(`chip("${label}"`));
assert.match(ui, /const minute = liveMinute\(m, now\)/);
const css = read('app/globals.css');
for (const match of css.matchAll(/(?:\.matches-board \.fixture-match-row|\.tl-competition-fixture)\s*\{[^}]*?grid-template-columns:\s*(\d+px) minmax\(0,1fr\) \d+px minmax\(0,1fr\) (\d+px)/g)) assert.equal(match[1], match[2]);
assert.ok(css.includes('.fixture-status-slot { display: flex; align-items: center; justify-content: center;'));
console.log('Fixture status placement, centred scores, shootout marker and status labels: all checks passed.');
