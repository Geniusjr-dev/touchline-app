import assert from "node:assert/strict";
import { standingsColumns, standingsValues, leagueScopedRows, qualificationMarker, qualificationDisplayLabel } from "../lib/standings-display.mjs";
const rows = [
  {id:"a",name:"A",pl:3,w:2,d:0,l:1,gf:5,ga:3,pts:6,form:["W","L","W"],homeRecord:{pl:1,w:0,d:0,l:1,gf:0,ga:1,pts:0}},
  {id:"b",name:"B",pl:3,w:2,d:0,l:1,gf:6,ga:3,pts:6,homeRecord:{pl:2,w:2,d:0,l:0,gf:4,ga:0,pts:6}},
  {id:"c",name:"C",pl:1,w:0,d:0,l:1,gf:0,ga:1,pts:0}
];
assert.deepEqual(standingsColumns("full"), ["MP","W","D","L","GF:GA","GD","PTS"]);
assert.deepEqual(standingsColumns("short"), ["MP","GD","PTS"]);
assert.deepEqual(standingsColumns("form"), ["MP","Form","PTS"]);
assert.equal(standingsValues(rows[0]).GD,"+2");
assert.equal(standingsValues(rows[2]).GD,"-1");
assert.equal(standingsValues(rows[0])["GF:GA"],"5:3");
assert.deepEqual(standingsValues({...rows[0],form:["L","L","W","D","W","W"]}).Form,["L","W","D","W","W"]);
assert.deepEqual(leagueScopedRows(rows,"overall").map(r=>r.id),["b","a","c"]);
assert.equal(leagueScopedRows(rows,"home")[0].pts,6);
assert.equal(rows[0].pts,6);
assert.equal(qualificationMarker("direct").kind,"direct");
assert.equal(qualificationMarker("provisional").kind,"direct");
assert.equal(qualificationMarker("third").kind,"third");
assert.equal(qualificationMarker(null),null);
assert.equal(qualificationDisplayLabel("1/8"), "the quarter-finals");
assert.equal(qualificationDisplayLabel("the Round of 16"), "the Round of 16");
console.log("Shared standings: all checks passed.");
