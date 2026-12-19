import { knockoutRound, matchWinner } from "./tournament.mjs";

const QF = "Quarter-finals", SF = "Semi-finals", TP = "Third place", F = "Final";
const slots = [
  ["QF1", QF], ["QF2", QF], ["QF3", QF], ["QF4", QF],
  ["SF1", SF], ["SF2", SF], ["TP", TP], ["F", F],
];
export const KNOCKOUT_CONFIG = {
  "afca54cf-33ee-4506-a81e-be745e2eea84": {
    "competition": "c05c9b01-2be6-4c7c-ae3c-3271d3181da0",
    "groupCount": 4,
    "teamCount": 3,
    "matches": {
      "QF1": "15b9cce7-19bb-be6c-936a-0ba2ea3389cf",
      "QF2": "40751f2d-599a-11f6-44ee-7f1887778222",
      "QF3": "3905e3d5-46dc-ab6b-5d5d-f09f12914e2f",
      "QF4": "a2bef2c0-e80b-9a68-9f2b-f406ed48ab0e",
      "SF1": "842f2f8d-4964-221a-c959-0707f8d1b9f1",
      "SF2": "8521ad57-2ce7-956c-ade7-0462e2b27cf2",
      "TP": "f8476715-b5a9-95ca-406b-6d13ace2d434",
      "F": "23c09ac1-b2fd-d7ba-5ac2-f640988e0c46"
    }
  },
  "9951b0f5-c31c-426d-b225-b421d282649f": {
    "competition": "013f3c6e-4aa1-486f-a0f9-1d031265655e",
    "groupCount": 3,
    "teamCount": 4,
    "matches": {
      "QF1": "f1889408-9fe1-4b30-904c-05ac4ed91068",
      "QF2": "7180857c-981c-4eff-a1f4-aa12291edce9",
      "QF3": "b25a7e12-10ab-4c9e-8971-f0ef94a93e64",
      "QF4": "0427ce8a-84b4-4165-aaf0-4e27c7345e6a",
      "SF1": "f39fffb4-fd68-4cb5-972e-1a94cda969c7",
      "SF2": "63959465-870d-4f9f-baab-8050faf5a3ef",
      "TP": "c060c597-b087-4f85-b137-45e4ab55d410",
      "F": "c4d0bb86-d8f8-46c1-892c-c4b81198372f"
    }
  }
};
const final = m => ["ft", "awarded"].includes(m.status) && !m.abandoned;
const rankCompare = (a,b) => b.pts-a.pts || (b.gf-b.ga)-(a.gf-a.ga) || b.gf-a.gf;
const groupLetter = n => String.fromCharCode(64+n);
const rank = (rows, position) => {
  const row = rows[position-1];
  // Alphabetical ordering is not an official tie-break.
  if (!row || !row.pl || rows.some(other => other.id !== row.id && rankCompare(row,other) === 0)) return null;
  return row.id;
};

// Display-only projections. Never persist these participants or use them to score a match.
export function liveKnockout(season, competition) {
  const matches = season.matches || [];
  const original = { matches, projected:false };
  const tables = (season.groupTables || []).slice().sort((a,b)=>a.group-b.group);
  const groupMatches = matches.filter(m=>Number(m.groupNumber)>0 && !knockoutRound(m.round));
  const config = KNOCKOUT_CONFIG[season.id];
  if (!config || competition.id !== config.competition || Number(season.knockout_slots)!==8) return original;
  const { groupCount,teamCount } = config;
  const isBowmarie = groupCount===4;
  if (tables.length!==groupCount) return original;
  const seeds = new Map();
  const seen = new Set();
  for (let i=0;i<tables.length;i++) {
    const {group,rows} = tables[i];
    if (Number(group)!==i+1 || rows.length!==teamCount ||
        rows.some(r=>!r.id || seen.has(r.id) || ![r.pl,r.pts,r.gf,r.ga].every(Number.isFinite))) return original;
    const ids = new Set(rows.map(r=>r.id));
    if (ids.size!==teamCount) return original;
    rows.forEach(r=>seen.add(r.id));
    const games = groupMatches.filter(m=>Number(m.groupNumber)===i+1);
    const pairs = new Set(games.map(m=>[m.home,m.away].sort().join(":")));
    if (games.length!==teamCount*(teamCount-1)/2 || pairs.size!==games.length ||
        games.some(m=>!ids.has(m.home)||!ids.has(m.away)||m.home===m.away)) return original;
    const sorted = rows.slice().sort(rankCompare);
    const letter = groupLetter(i+1);
    for(let p=1;p<=teamCount;p++) seeds.set(letter+p,rank(sorted,p));
  }
  let qf;
  if (isBowmarie) {
    qf = [["A1","B2"],["B1","A2"],["C1","D2"],["D1","C2"]];
  } else {
    const thirds = tables.map(({group,rows})=>{
      const key=groupLetter(Number(group))+"3";
      return { ...rows.find(r=>r.id===seeds.get(key)), key };
    });
    // An unresolved third-place rank or a tie across the qualification cutoff must not
    // choose a pairing arbitrarily. Direct seeds remain visible.
    let a="Best third", b="Best third";
    if (thirds.every(r=>r.id)) {
      thirds.sort(rankCompare);
      if (rankCompare(thirds[1],thirds[2])!==0) {
        const keys = thirds.slice(0,2).map(r=>r.key).sort().join(",");
        a=keys==="A3,C3"?"C3":"B3";
        b=keys==="B3,C3"?"C3":"A3";
      }
    }
    qf=[["A1",a],["B2","C2"],["B1",b],["C1","A2"]];
  }

  const actual = matches.filter(m=>knockoutRound(m.round));
  // The IDs, not kickoff times or the order returned by the database, define the bracket.
  // Bowmarie's existing knockout fixtures do not yet have kickoff times.
  if (actual.length!==8) return original;
  const byCode=new Map();
  for (const [code,round] of slots) {
    const existing=actual.find(m=>m.id===config.matches[code]);
    if (!existing || knockoutRound(existing.round)?.name!==round) return original;
    byCode.set(code,{...existing,knockoutSlot:code});
  }
  const drawable=m=>m.status==="scheduled" && !m.abandoned && !m.clock_started_at &&
    !m.clock_elapsed_seconds && !m.hs && !m.as;
  function show(code, values, labels) {
    const m=byCode.get(code);
    if(season.completed || !drawable(m)) return;
    const updated={...m};
    let pending=false;
    for (const [i,side] of ["home","away"].entries()) {
      if(!m[side]) {
        pending=true;
        updated[side]=values[i] || null;
        updated[side+"Seed"]=labels[i];
      }
    }
    if (updated.home && updated.home===updated.away) {
      // Never show the same team on both sides, including when an official ruling
      // differs from the current provisional ranking.
      if (!m.home) updated.home=null;
      if (!m.away) updated.away=null;
    }
    if(pending) byCode.set(code,{...updated,projection:true});
  }
  qf.forEach((pair,i)=>show("QF"+(i+1),pair.map(s=>seeds.get(s)),pair));
  // Only advance winners of real, final matches. Preview participants never determine a winner.
  const winner=code=>{
    const m=byCode.get(code);
    return m && !m.projection && final(m) ? matchWinner(m) : null;
  };
  const loser=code=>{
    const m=byCode.get(code), w=winner(code);
    return w ? (m.home===w?m.away:m.home) : null;
  };
  show("SF1",[winner("QF1"),winner("QF2")],["W QF1","W QF2"]);
  show("SF2",[winner("QF3"),winner("QF4")],["W QF3","W QF4"]);
  show("F",[winner("SF1"),winner("SF2")],["W SF1","W SF2"]);
  show("TP",[loser("SF1"),loser("SF2")],["L SF1","L SF2"]);
  const display=[...byCode.values()];
  return {matches:display,projected:display.some(m=>m.projection)};
}
