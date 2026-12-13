import assert from 'node:assert/strict';
import { followedFixtures, newsForFollowing, newsExcerpt, safeCoverUrl, searchPattern, rankSearchRows, searchCompetitionName } from '../lib/discovery.mjs';
const matches = [
  { id: 'old', home: 'a', away: 'b', status: 'scheduled', date: '2026-12-01' },
  { id: 'next', home: 'a', away: 'b', status: 'scheduled', date: '2026-12-15', time: '07:30' },
  { id: 'live', home: 'c', away: 'a', status: 'ht', date: '2026-12-13' },
  { id: 'finished', home: 'c', away: 'a', status: 'ft', date: '2026-12-13' },
  { id: 'other', home: 'd', away: 'e', status: 'scheduled', date: '2026-12-14' },
];
const feed = { competitions: [{ id: 'cup', matches }, { id: 'other-cup', matches: [matches[1]] }] };
assert.deepEqual(followedFixtures(feed, [{type:'team',id:'a'}, {type:'match',id:'next'}], '2026-12-13').map(m=>m.id), ['live','next']);
assert.deepEqual(followedFixtures(feed, [{type:'competition',id:'cup'}], '2026-12-13').map(m=>m.id), ['live','other','next']);
assert.deepEqual(followedFixtures(feed, [], '2026-12-13'), []);
const stories = [{id:1,team_id:'a',competition_id:'cup'},{id:2,competition_id:'other-cup'},{id:3},{id:4,team_id:'a'}];
assert.deepEqual(newsForFollowing(stories,[{type:'team',id:'a'},{type:'competition',id:'cup'}]).map(p=>p.id),[1,4]);
assert.deepEqual(newsForFollowing(stories,[{type:'match',id:1}]),[]);
assert.equal(newsExcerpt('  Hello\n world  '), 'Hello world');
assert.equal(newsExcerpt('First second third', 12), 'First second…');
assert.equal(safeCoverUrl('https://example.com/photo.png'), 'https://example.com/photo.png');
for(const url of ['javascript:alert(1)','http://example.com','https://user:pass@example.com','bad']) assert.equal(safeCoverUrl(url),null);
assert.equal(searchPattern('a%b_c\\d'), '%a\\%b\\_c\\\\d%');
assert.deepEqual(rankSearchRows([{id:1,name:'Young Lions'},{id:2,name:'Lions'},{id:3,name:'Lions FC'},{id:2,name:'Lions'}],'lions').map(r=>r.id),[2,3,1]);
assert.equal(searchCompetitionName({name:'Bowmarie Community Gala'}),'Bowmarie Gala');
console.log('Discovery: personalised fixtures, news metadata, search and display checks passed.');
