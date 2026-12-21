import assert from 'node:assert/strict';
import fs from 'node:fs';
import { teamFixtureDisplay as display, visibleFixtureCompetition as competition, TEAM_FIXTURE_RESULT_COLORS } from '../lib/team-fixture-display.mjs';

const normal = { id: 'fixture', home: 'a', away: 'b', status: 'ft', hs: 3, as: 1, time: '15:30' };
assert.equal(display(normal, 'a').outcome, 'W');
assert.equal(display(normal, 'b').outcome, 'L');
assert.equal(display(normal, 'other').outcome, null);
assert.equal(display(normal, 'a').showStatus, false);
assert.equal(display(normal, 'a').scoreText, '3 - 1');
assert.equal(display({ ...normal, hs: 1 }, 'a').outcome, 'D');
assert.equal(display({ ...normal, hs: 1, as: 2 }, 'b').outcome, 'W');
assert.equal(display({ ...normal, hs: null }, 'a').outcome, null);
assert.equal(display({ ...normal, home: null }, 'a').outcome, null);
const pens = { ...normal, hs: 1, as: 1, shootout: { home: 4, away: 5 } };
assert.equal(display(pens, 'a').outcome, 'L');
assert.equal(display(pens, 'b').outcome, 'W');
assert.equal(display(pens, 'b').penLoser, 'a');
assert.equal(display(pens, 'a').scoreText, '1 - 1');
assert.equal(display(pens, 'a').decidedOnPens, true);
assert.equal(display({ ...pens, shootout: { home: null, away: null } }, 'a').decidedOnPens, false);
for (const status of ['live', 'ht', 'et_live', 'et_ht']) {
  const value = display({ ...normal, status }, 'a');
  assert.equal(value.showScore, true);
  assert.equal(value.showStatus, true);
  assert.equal(value.resultColor, null);
}
for (const status of ['scheduled', 'cancelled', 'postponed']) {
  const value = display({ ...normal, status }, 'a');
  assert.equal(value.showScore, false);
  assert.equal(value.scoreText, '15:30');
  assert.equal(value.resultColor, null);
  assert.equal(value.showStatus, status !== 'scheduled');
}
assert.equal(display({ ...normal, abandoned: true }, 'a').outcome, null);
assert.equal(display({ ...normal, abandoned: true }, 'a').showStatus, true);
assert.equal(display({ ...normal, status: 'awarded' }, 'a').outcome, 'W');
assert.equal(display({ ...normal, status: 'awarded' }, 'a').showStatus, true);
assert.equal(display({ ...normal, status: 'scheduled', time: null }, 'a').scoreText, 'TBD');
assert.equal(competition({ competitionName: 'IMEC', seasonLabel: '2026/2027' }), 'IMEC · 2026/2027');
assert.equal(competition({ competitionName: 'Bowmarie Gala 2026', seasonLabel: '2026' }), 'Bowmarie Gala 2026');
const lum = str => {
  const rgb = str.slice(1).match(/../g).map(h => parseInt(h, 16) / 255).map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
  return rgb[0] * .2126 + rgb[1] * .7152 + rgb[2] * .0722;
};
for (const color of Object.values(TEAM_FIXTURE_RESULT_COLORS)) assert.ok(1.05 / (lum(color) + .05) >= 4.5, 'White result text meets AA contrast');

const read = f => fs.readFileSync(new URL('../' + f, import.meta.url), 'utf8');
const matchCentre = read('components/MatchCentre.jsx');
assert.match(matchCentre, /m\.status === "ht"[^\n]*>Half time<\/span>/);
assert.match(matchCentre, /m\.status === "et_ht"[^\n]*>Extra-time break<\/span>/);
assert.ok(matchCentre.includes('LiveMatchClock'));
const team = read('components/TeamCentre.jsx');
assert.ok(team.includes('<TeamFixtureList matches={ordered} teams={state.teams} teamId={state.team.id}'));
assert.ok(team.includes('profileSeasonKey'));
for (const file of ['components/MatchesHome.jsx','components/CompetitionFixtureRow.jsx']) {
  const source = read(file);
  assert.ok(source.includes('fixture-status-slot'));
  assert.ok(source.includes('FixtureRefinement.module.css'));
}
assert.ok(read('components/MatchesHome.jsx').includes('MatchNotificationButton'));
console.log('Fixture refinement checks passed: outcomes, penalties, live/exceptional status, contrast, filter preservation and half-time display.');
