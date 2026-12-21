import { isMatchComplete } from "./shootout-phase.mjs";
import { knockoutRound, matchWinner } from "./tournament.mjs";
import { readKnockoutConfig,projectedSeeds,stageName } from "./knockout-config.mjs";

const final = m => isMatchComplete(m,"tournament");

// Use already loaded standings when available; compute from the same visible match
// snapshot for the lighter Match Centre bracket query.
function tablesFromFixtures(matches,config) {
  const groups=new Map(),pairs=new Set(),seen=new Map();
  for(const m of matches){
    if(!m.groupNumber||knockoutRound(m.round))continue;
    const g=Number(m.groupNumber);
    if(g<1||g>config.groupCount||!m.home||!m.away||m.home===m.away)return [];
    const key=g+":"+[m.home,m.away].sort().join(":");
    if(pairs.has(key))return [];
    pairs.add(key);
    if(!groups.has(g))groups.set(g,new Map());
    for(const [id,gf,ga] of [[m.home,m.hs,m.as],[m.away,m.as,m.hs]]){
      if(seen.has(id)&&seen.get(id)!==g)return [];
      seen.set(id,g);
      const rows=groups.get(g);
      if(!rows.has(id))rows.set(id,{id,pl:0,pts:0,gf:0,ga:0});
      if(["ft","awarded","live","ht","et_live","et_ht"].includes(m.status)&&Number.isFinite(gf)&&Number.isFinite(ga)){
        const r=rows.get(id);r.pl++;r.gf+=gf;r.ga+=ga;r.pts+=gf>ga?3:gf===ga?1:0;
      }
    }
  }
  if(groups.size!==config.groupCount||pairs.size!==config.groupCount*config.teamCount*(config.teamCount-1)/2||[...groups.values()].some(rows=>rows.size!==config.teamCount))return [];
  return [...groups].map(([group,rows])=>({group,rows:[...rows.values()]}));
}

export function liveKnockout(season,competition) {
  const matches=season.matches||[],original={matches,projected:false};
  const config=readKnockoutConfig(season);
  if(!config||Number(season.knockout_slots)!==config.entrants)return original;
  const actual=matches.filter(m=>knockoutRound(m.round));
  if(actual.length!==config.slots.length)return original;
  const byCode=new Map();
  for(const [index,s] of config.slots.entries()){
    const m=actual.find(m=>m.id===s.matchId);
    if(!m||knockoutRound(m.round)?.name!==stageName(s.size)||byCode.has(s.code))return original;
    byCode.set(s.code,{...m,knockoutSlot:s.code,knockoutOrder:index,homeSource:s.home,awaySource:s.away});
  }
  // Do not infer ranks from an incomplete or invalid group schedule.
  const fixtureTables=tablesFromFixtures(matches,config);
  const tables=fixtureTables.length?(season.groupTables?.length?season.groupTables:fixtureTables):[];
  const seeds=tables.length?projectedSeeds(tables,config):new Map();
  const winner=code=>{const m=byCode.get(code);return m&&!m.projection&&final(m)?matchWinner(m):null;};
  const resolve=source=>{
    if(source.startsWith("W:"))return winner(source.slice(2));
    if(source.startsWith("L:")){const code=source.slice(2),w=winner(code),m=byCode.get(code);return w?(m.home===w?m.away:m.home):null;}
    return seeds.get(source)||null;
  };
  for(const s of config.slots.slice().sort((a,b)=>b.size-a.size)){
    const m=byCode.get(s.code);
    if(season.completed||m.status!=="scheduled"||m.abandoned||m.clock_started_at||m.clock_elapsed_seconds||m.hs||m.as)continue;
    const updated={...m};
    let pending=false;
    for(const side of ["home","away"])if(!m[side]){
      pending=true;updated[side]=resolve(s[side]);updated[side+"Seed"]=s[side].replace("W:","W ").replace("L:","L ").replace("T:","Best ");
    }
    if(updated.home&&updated.home===updated.away){if(!m.home)updated.home=null;if(!m.away)updated.away=null;}
    if(pending)byCode.set(s.code,{...updated,projection:true});
  }
  const display=[...byCode.values()];
  return {matches:display,projected:display.some(m=>m.projection)};
}
