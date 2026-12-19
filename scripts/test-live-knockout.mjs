import assert from "node:assert/strict";
import { liveKnockout,KNOCKOUT_CONFIG } from "../lib/live-knockout.mjs";
import { buildKnockoutLayout } from "../lib/knockout-layout.mjs";
const [bowId,imecId]=Object.keys(KNOCKOUT_CONFIG);
const stages={QF1:"Quarter-final",QF2:"Quarter-final",QF3:"Quarter-final",QF4:"Quarter-final",
  SF1:"Semi-final",SF2:"Semi-final",TP:"Third-place play-off",F:"Final"};
function season(id) {
  const cfg=KNOCKOUT_CONFIG[id], n=cfg.groupCount,size=cfg.teamCount;
  const groupTables=[],matches=[];
  for(let g=1;g<=n;g++) {
    const rows=Array.from({length:size},(_,i)=>({id:`${g}-${i+1}`,pl:size-1,pts:3*(size-1-i),gf:8-i-g,ga:i}));
    groupTables.push({group:g,rows});
    for(let i=0;i<size;i++) for(let j=i+1;j<size;j++)
      matches.push({id:`G-${g}-${i}-${j}`,groupNumber:g,round:"Group stage",home:rows[i].id,away:rows[j].id,status:"ft",date:"2026-12-15",hs:1,as:0});
  }
  // All kickoff times missing; reverse slot order to prove IDs, not query order, drive the pathway.
  matches.push(...Object.entries(cfg.matches).reverse().map(([code,matchId])=>({id:matchId,round:stages[code],home:null,away:null,status:"scheduled",date:"2026-12-21",time:null,hs:0,as:0})));
  return {id,groupTables,matches,knockout_slots:8};
}
const b=season(bowId),bow={id:KNOCKOUT_CONFIG[bowId].competition,name:"Bowmarie Community Gala"};
let p=liveKnockout(b,bow);
assert.equal(p.projected,true);
assert.equal(p.matches.length,8);
assert.deepEqual(p.matches.slice(0,4).map(m=>[m.home,m.away]),[
  ["1-1","2-2"],["2-1","1-2"],["3-1","4-2"],["4-1","3-2"]
]);
const cfg=KNOCKOUT_CONFIG[bowId].matches;
const paths=buildKnockoutLayout(p.matches).paths;
assert.equal(paths.length,6);
for(const [from,to] of [["QF1","SF1"],["QF2","SF1"],["QF3","SF2"],["QF4","SF2"],["SF1","F"],["SF2","F"]]) {
  assert(paths.some(x=>x.from===cfg[from]&&x.to===cfg[to]),from+" must feed "+to);
}
assert.equal(b.matches.length,20);
b.groupTables[0].rows[1].pts=10;
p=liveKnockout(b,bow);
assert.equal(p.matches[0].home,"1-2");
assert.equal(p.matches[1].away,"1-1");
b.groupTables[0].rows[1]={...b.groupTables[0].rows[0],id:"1-2"};
p=liveKnockout(b,bow);
assert.equal(p.matches[0].home,null);
assert.equal(p.matches[1].away,null);
const real=season(bowId);
const qf1=real.matches.find(m=>m.id===cfg.QF1);
Object.assign(qf1,{home:"1-1",away:"2-2",status:"ft",hs:1,as:1,shootout:{home:2,away:4}});
const qf4=real.matches.find(m=>m.id===cfg.QF4);
Object.assign(qf4,{home:"4-1"});
p=liveKnockout(real,bow);
assert.equal(p.matches[0].id,qf1.id);
assert.equal(p.matches[0].projection,undefined);
assert.equal(p.matches[3].home,"4-1");
assert.equal(p.matches[4].home,"2-2");
assert.equal(p.matches[4].away,null);
assert.equal(real.matches.find(m=>m.id===cfg.SF1).home,null);
assert.equal(liveKnockout({...real,completed:true},bow).projected,false);
assert.equal(liveKnockout(real,{id:"other",name:"Other Cup"}).projected,false);
const imec=season(imecId),icom={id:KNOCKOUT_CONFIG[imecId].competition,name:"IMEC"};
p=liveKnockout(imec,icom);
assert.deepEqual(p.matches.slice(0,4).map(m=>[m.home,m.away]),[
  ["1-1","2-3"],["2-2","3-2"],["2-1","1-3"],["3-1","1-2"]
]);
const copy=imec.groupTables[1].rows[2];
imec.groupTables[2].rows[2]={...copy,id:"3-3"};
p=liveKnockout(imec,icom);
assert.equal(p.matches[0].away,null);
assert.equal(p.matches[2].away,null);
assert.equal(p.matches[1].away,"3-2");
console.log("Live knockout tests passed: exact slots, missing kickoffs, live changes, ties, penalties and fixed paths");
