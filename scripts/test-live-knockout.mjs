import assert from "node:assert/strict";
import {liveKnockout} from "../lib/live-knockout.mjs";
import {buildKnockoutLayout} from "../lib/knockout-layout.mjs";
import {createDraft,stageName,validateDraft,projectedSeeds,configuredQualification,groupCombinations} from "../lib/knockout-config.mjs";
const comp={id:"new-tournament"};
function season(config){
 const groups=[],matches=[];
 for(let g=1;g<=config.groupCount;g++){
  const rows=Array.from({length:config.teamCount},(_,i)=>({id:g+"-"+(i+1),pl:config.teamCount-1,pts:3*(config.teamCount-1-i),gf:100-g-i,ga:i}));
  groups.push({group:g,rows});
  for(let i=0;i<rows.length;i++)for(let j=i+1;j<rows.length;j++)matches.push({id:`G${g}-${i}-${j}`,groupNumber:g,round:"Group stage",home:rows[i].id,away:rows[j].id,hs:1,as:0,status:"ft"});
 }
 const c={...config,slots:config.slots.map(s=>({...s,matchId:"test-"+s.code}))};
 matches.push(...c.slots.slice().reverse().map(s=>({id:s.matchId,round:stageName(s.size),home:null,away:null,hs:0,as:0,status:"scheduled",time:null,date:"2027-03-01"})));
 return {id:"any-edition",knockout_slots:c.entrants,tournament_knockout_rules:{config:c},groupTables:groups,matches};
}
function draft(n,g,size,bronze=true,wc=n%g){
 const c=createDraft({entrants:n,groupCount:g,teamCount:size,bronze:bronze&&n>=4,wildcardCount:wc,stageOf:()=>null});
 c.slots.forEach(s=>{s.date="2027-03-01";});
 validateDraft(c);
 return c;
}
const bow=season(draft(8,4,3)),p=liveKnockout(bow,comp);
assert.deepEqual(p.matches.filter(m=>m.knockoutSlot.startsWith("QF")).map(m=>[m.home,m.away]),[["1-1","2-2"],["2-1","1-2"],["3-1","4-2"],["4-1","3-2"]]);
const path=buildKnockoutLayout(p.matches).paths;
assert.equal(path.length,6);
for(const [from,to] of [["QF1","SF1"],["QF2","SF1"],["QF3","SF2"],["QF4","SF2"],["SF1","F"],["SF2","F"]])assert(path.some(x=>x.from==="test-"+from&&x.to==="test-"+to));
bow.groupTables[0].rows[1].pts=10;
assert.equal(liveKnockout(bow,comp).matches[0].home,"1-2");
bow.groupTables[0].rows[1]={...bow.groupTables[0].rows[0],id:"1-2"};
assert.equal(liveKnockout(bow,comp).matches[0].home,null);
const real=season(draft(8,4,3));
Object.assign(real.matches.find(m=>m.id==="test-QF1"),{home:"1-1",away:"2-2",status:"ft",hs:1,as:1,shootout:{home:2,away:4}});
Object.assign(real.matches.find(m=>m.id==="test-QF4"),{home:"4-1"});
const r=liveKnockout(real,comp);
assert.equal(r.matches.find(m=>m.knockoutSlot==="SF1").home,"2-2");
assert.equal(r.matches.find(m=>m.knockoutSlot==="QF4").home,"4-1");
assert.equal(real.matches.find(m=>m.id==="test-SF1").home,null);
assert.equal(liveKnockout({...real,completed:true},comp).projected,false);
const imec=draft(8,3,4,true,2);
imec.wildcard={count:2,rank:3,mode:"matrix",matrix:{"A,B":["B3","A3"],"A,C":["C3","A3"],"B,C":["B3","C3"]}};
const sources=[["A1","T:1"],["B2","C2"],["B1","T:2"],["C1","A2"]];imec.slots.filter(s=>s.size===8).forEach((s,i)=>[s.home,s.away]=sources[i]);
validateDraft(imec);
const im=season(imec);
assert.deepEqual(liveKnockout(im,comp).matches.slice(0,4).map(m=>[m.home,m.away]),[["1-1","2-3"],["2-2","3-2"],["2-1","1-3"],["3-1","1-2"]]);
im.groupTables[2].rows[2]={...im.groupTables[1].rows[2],id:"3-3"};
assert.equal(liveKnockout(im,comp).matches[0].away,null);
assert.equal(liveKnockout(im,comp).matches[2].away,null);
for(const n of [2,4,8,16,32,64]){
 const g=n===2?1:n/2; // 64 entrants can use four direct qualifiers from 16 groups.
 const c=n===64?draft(64,16,4,true,0):draft(n,g,n===2?4:3,n>=4,0);
 const ss=season(c);const proj=liveKnockout(ss,comp);
 assert.equal(proj.matches.length,n-1+(n>=4?1:0));
 assert.equal(buildKnockoutLayout(proj.matches).paths.length,n-2);
 // No hardcoded ID or fixture order required, even when no group table was loaded.
 assert.equal(liveKnockout({...ss,groupTables:undefined},comp).projected,true);
}
const custom=draft(4,2,3);
custom.slots[0].home="B1";custom.slots[0].away="A2";custom.slots[1].home="A1";custom.slots[1].away="B2";
validateDraft(custom);
const cc=season(custom);assert.equal(liveKnockout(cc,comp).matches[0].home,"2-1");
const dup=structuredClone(custom);dup.slots[1].home=dup.slots[0].home;assert.throws(()=>validateDraft(dup));
const cycle=structuredClone(custom);cycle.slots.find(s=>s.code==="F").home="W:F";assert.throws(()=>validateDraft(cycle));
const matrix=structuredClone(imec);delete matrix.wildcard.matrix["A,B"];assert.throws(()=>validateDraft(matrix));
assert.equal(configuredQualification(cc,false).wanted,0);
const wildcard=season(draft(4,3,3,true,1));assert.equal(configuredQualification(wildcard,false).wanted,1);
assert.equal(groupCombinations(26,13),null);
assert.equal(liveKnockout({...real,tournament_knockout_rules:null},comp).projected,false);
console.log("Configurable knockout tests passed: 2 to 64 entrants, custom pairings, matrix, ties, partial results, paths and validation.");
