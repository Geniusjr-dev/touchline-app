// Pure declarative knockout rules. No competition/edition IDs belong here.
export const entrantOptions = [2,4,8,16,32,64];
export const letter = n => String.fromCharCode(64+n);
export const stageName = size => size===0?"Third place":size===2?"Final":size===4?"Semi-finals":size===8?"Quarter-finals":`Round of ${size}`;
export const stageCode = (size,i) => size===0?"TP":size===2?"F":size===4?`SF${i}`:size===8?`QF${i}`:`R${size}-${i}`;
export function slotShape(entrants,bronze=false) {
  if(!entrantOptions.includes(entrants) || (bronze&&entrants<4)) return [];
  const slots=[];
  for(let size=entrants;size>=2;size/=2) for(let i=1;i<=size/2;i++) slots.push({code:stageCode(size,i),size});
  if(bronze) slots.push({code:"TP",size:0});
  return slots;
}
export function readKnockoutConfig(season) {
  const relation=season?.tournament_knockout_rules;
  const config=Array.isArray(relation)?relation[0]?.config:relation?.config;
  return config?.version===1 && Array.isArray(config.slots) ? config : null;
}
export const compareRank=(a,b)=>b.pts-a.pts||(b.gf-b.ga)-(a.gf-a.ga)||b.gf-a.gf;
export function groupCombinations(groupCount,count,limit=128) {
  if(!Number.isInteger(count)||count<1||count>groupCount)return [];
  const result=[];
  function walk(start,chosen) {
    if(result.length>limit)return;
    if(chosen.length===count){result.push(chosen.join(","));return;}
    for(let i=start;i<=groupCount-(count-chosen.length)+1 && result.length<=limit;i++)walk(i+1,[...chosen,letter(i)]);
  }
  walk(1,[]);
  return result.length>limit?null:result;
}
export function qualifierSources(config) {
  const {groupCount,teamCount,wildcard:w}=config;
  const group=[];
  for(let g=1;g<=groupCount;g++) for(let p=1;p<=teamCount;p++) if(!w?.count||p!==w.rank)group.push(letter(g)+p);
  return [...group,...Array.from({length:w?.count||0},(_,i)=>`T:${i+1}`)];
}
export function sourceOptions(config,slot) {
  if(slot.size===config.entrants)return qualifierSources(config);
  const prior=slot.size===0?4:slot.size*2;
  return config.slots.filter(s=>s.size===prior).map(s=>`${slot.size===0?"L":"W"}:${s.code}`);
}
export function createDraft({entrants,groupCount,teamCount,bronze=true,wildcardCount,wildcardRank,matches=[],stageOf}) {
  bronze=Boolean(bronze&&entrants>=4);
  const count=Math.max(0,Math.min(groupCount,entrants,wildcardCount??entrants%groupCount));
  const rank=wildcardRank??Math.min(teamCount,Math.floor(entrants/groupCount)+1);
  const wildcard={count,rank,mode:"rank",matrix:{}};
  const shape=slotShape(entrants,bronze);
  let seeds=[];
  if(!count && entrants===2*groupCount && groupCount%2===0) {
    for(let g=1;g<=groupCount;g+=2) seeds.push(letter(g)+"1",letter(g+1)+"2",letter(g+1)+"1",letter(g)+"2");
  } else {
    for(let p=1;p<=teamCount && seeds.length<entrants-count;p++) {
      if(count&&p===rank)continue;
      for(let g=1;g<=groupCount&&seeds.length<entrants-count;g++)seeds.push(letter(g)+p);
    }
    seeds.push(...Array.from({length:count},(_,i)=>`T:${i+1}`));
  }
  let nextSeed=0;
  const slots=shape.map(s=>{
    const stage=shape.filter(t=>t.size===s.size);
    const index=stage.findIndex(t=>t.code===s.code);
    const candidates=matches.filter(m=>stageOf(m)===s.size).slice().sort((a,b)=>[a.match_date||"",a.kickoff||"",a.id].join("|").localeCompare([b.match_date||"",b.kickoff||"",b.id].join("|")));
    const existing=candidates[index];
    let home,away;
    if(s.size===entrants){home=seeds[nextSeed++]||"";away=seeds[nextSeed++]||"";}
    else if(s.size===0){home="L:SF1";away="L:SF2";}
    else{home="W:"+stageCode(s.size*2,index*2+1);away="W:"+stageCode(s.size*2,index*2+2);}
    return {...s,home,away,matchId:existing?.id||null,date:existing?.match_date||"",kickoff:existing?.kickoff||"",venue:existing?.venue_name||""};
  });
  return {version:1,entrants,groupCount,teamCount,wildcard,slots};
}
export function validateDraft(config) {
  const {entrants,groupCount,teamCount,wildcard:w,slots}=config;
  const bronze=slots.some(s=>s.size===0),shape=slotShape(entrants,bronze);
  if(!shape.length || !Number.isInteger(groupCount)||groupCount<1||groupCount>26||!Number.isInteger(teamCount)||teamCount<2||entrants>groupCount*teamCount)throw Error("Invalid group or bracket size.");
  if(!Number.isInteger(w.count)||w.count<0||w.count>Math.min(groupCount,entrants)||!Number.isInteger(w.rank)||w.rank<1||w.rank>teamCount||!["rank","matrix"].includes(w.mode))throw Error("Invalid best-ranked qualification settings.");
  if(slots.length!==shape.length||shape.some(s=>slots.filter(t=>t.code===s.code&&t.size===s.size).length!==1))throw Error("Incomplete knockout bracket.");
  const ids=slots.map(s=>s.matchId).filter(Boolean);
  if(new Set(ids).size!==ids.length)throw Error("A fixture cannot fill two slots.");
  for(const size of new Set(slots.map(s=>s.size))) {
    const group=slots.filter(s=>s.size===size),src=group.flatMap(s=>[s.home,s.away]);
    const allowed=sourceOptions(config,group[0]);
    if(src.some(s=>!allowed.includes(s))||new Set(src).size!==src.length)throw Error(`${stageName(size)}: choose each source once.`);
    if(size===entrants && Array.from({length:w.count},(_,i)=>`T:${i+1}`).some(s=>!src.includes(s)))throw Error("Every selected best-ranked qualifier must have a slot.");
  }
  if(w.count&&w.mode==="matrix"){
    const combinations=groupCombinations(groupCount,w.count);
    if(!combinations)throw Error("Too many group combinations for a matrix. Use ranking.");
    for(const key of combinations) {
      const values=w.matrix[key],expected=key.split(",").map(g=>g+w.rank).sort();
      if(!Array.isArray(values)||values.slice().sort().join(",")!==expected.join(","))throw Error(`Complete the qualifier order for groups ${key}.`);
    }
  }
  for(const s of slots)if(!s.matchId&&!/^\d{4}-\d{2}-\d{2}$/.test(s.date||""))throw Error(`${s.code}: choose an existing fixture or enter a date.`);
  return true;
}

// Only unambiguous group ranks or qualifying combinations produce a projection.
export function projectedSeeds(tables,config) {
  const seeds=new Map(),ranked=[];
  for(const {group,rows} of tables) {
    const sorted=rows.slice().sort(compareRank);
    sorted.forEach((row,i)=>{
      const clear=row.pl>0&&!sorted.some(other=>other.id!==row.id&&compareRank(row,other)===0);
      if(clear)seeds.set(letter(Number(group))+(i+1),row.id);
    });
    const pos=config.wildcard.rank;
    if(sorted[pos-1])ranked.push({...sorted[pos-1],group:Number(group)});
  }
  ranked.sort(compareRank);
  const w=config.wildcard;
  if(!w.count||ranked.length!==config.groupCount||ranked.some(row=>!seeds.has(letter(row.group)+w.rank)))return seeds;
  const top=ranked.slice(0,w.count);
  if(ranked[w.count]&&compareRank(top.at(-1),ranked[w.count])===0)return seeds;
  if(w.mode==="matrix"){
    const key=top.map(r=>letter(r.group)).sort().join(",");
    const selected=w.matrix[key]||[];
    selected.forEach((s,i)=>seeds.set(`T:${i+1}`,seeds.get(s)));
  }else{
    top.forEach((r,i)=>{if(!ranked.some(other=>other.id!==r.id&&compareRank(r,other)===0))seeds.set(`T:${i+1}`,r.id);});
  }
  return seeds;
}
export function configuredQualification(season,complete) {
  const config=readKnockoutConfig(season);if(!config)return null;
  const tables=season.groupTables||[],status=new Map(),w=config.wildcard;
  const seeds=projectedSeeds(tables,config);
  const first=config.slots.filter(s=>s.size===config.entrants).flatMap(s=>[s.home,s.away]);
  for(const {group,rows} of tables){
    const sorted=rows.slice().sort(compareRank);
    sorted.forEach((r,i)=>{const key=letter(Number(group))+(i+1);if(first.includes(key))status.set(r.id,complete&&seeds.get(key)===r.id?"direct":"provisional");});
  }
  const ranked=w.count?tables.flatMap(({group,rows})=>{
    const row=rows.slice().sort(compareRank)[w.rank-1];return row?[{...row,group}]:[];
  }).sort(compareRank):[];
  const possible=new Set(Array.from({length:w.count},(_,i)=>seeds.get(`T:${i+1}`)).filter(Boolean));
  ranked.forEach((row,i)=>{
    if(possible.has(row.id))status.set(row.id,complete?"third":"possible");
    else if(i<w.count || (ranked[w.count-1]&&compareRank(row,ranked[w.count-1])===0))status.set(row.id,"possible");
  });
  return {ranked,wanted:w.count,status,roundLabel:config.entrants===8?"1/8":config.entrants===4?"the Semi-finals":config.entrants===2?"the Final":`the Round of ${config.entrants}`,wildcardRank:w.rank};
}
