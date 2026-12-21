"use client";

import { useCallback, useEffect, useState } from "react";
import { supabase } from "@/lib/supabase";
import { knockoutRound } from "@/lib/tournament.mjs";
import styles from "./CompetitionAdminWorkspace.module.css";
import { entrantOptions,stageName,groupCombinations,createDraft,sourceOptions,validateDraft } from "@/lib/knockout-config.mjs";

const input={width:"100%",padding:"9px 10px",background:"var(--co-inset)",border:"1px solid var(--co-control-line)",borderRadius:8,color:"var(--co-text)",minWidth:0};
const button={padding:"10px 14px",background:"var(--co-primary)",border:0,borderRadius:8,color:"var(--co-primary-text)",fontWeight:750,cursor:"pointer",minHeight:44};
const secondary={...button,background:"var(--co-secondary)",color:"var(--co-text)",border:"1px solid var(--co-control-line)"};
const columns={display:"grid",gridTemplateColumns:"repeat(auto-fit,minmax(min(180px,100%),1fr))",gap:10};
const box={padding:12,border:"1px solid var(--co-line)",borderRadius:10,marginTop:12,minWidth:0};
const statusText={fontSize:12,color:"var(--co-muted)",lineHeight:1.5};
function Field({label,children}){return <label style={{display:"grid",gap:5,fontSize:12,color:"var(--co-muted)"}}>{label}{children}</label>;}
function stageOf(m){const round=knockoutRound(m.match_round)?.name;return round==="Third place"?0:round==="Final"?2:round==="Semi-finals"?4:round==="Quarter-finals"?8:round?.startsWith("Round of ")?Number(round.slice(9)):null;}
const sourceLabel=s=>s.startsWith("W:")?"Winner "+s.slice(2):s.startsWith("L:")?"Loser "+s.slice(2):s.startsWith("T:")?"Best-ranked qualifier "+s.slice(2):"Group "+s[0]+", position "+s.slice(1);
const fixtureLabel=(m,teams)=>[m.match_date||"Date TBD",m.kickoff||"Time TBD",teams.find(t=>t.id===m.home_id)?.name||(m.home_id?"Assigned":"TBD"), "vs",teams.find(t=>t.id===m.away_id)?.name||(m.away_id?"Assigned":"TBD"),m.id.slice(0,8)].join(" ");
async function query(q){const {data,error}=await q;if(error)throw Error(error.message);return data;}

export default function KnockoutProgressionEditor({competition,teams=[],standalone=false}) {
  const [open,setOpen]=useState(standalone),[editions,setEditions]=useState([]),[editionId,setEditionId]=useState("");
  const [loaded,setLoaded]=useState(null),[draft,setDraft]=useState(null),[stage,setStage]=useState(null);
  const [busy,setBusy]=useState(false),[message,setMessage]=useState(""),[error,setError]=useState("");
  const [label,setLabel]=useState(""),[adopt,setAdopt]=useState(false);
  const loadEditions=useCallback(async()=>{
    const rows=await query(supabase.from("tournament_editions").select("id,label,completed,knockout_slots").eq("competition_id",competition.id).order("label",{ascending:false}));
    setEditions(rows||[]);
    setEditionId(prev=>rows?.some(x=>x.id===prev)?prev:rows?.[0]?.id||"");
    return rows;
  },[competition.id]);
  useEffect(()=>{if(open)loadEditions().catch(e=>setError(e.message));},[open,loadEditions]);
  const loadEdition=useCallback(async(id)=>{
    const [teams,matches,rule]=await Promise.all([
      query(supabase.from("tournament_edition_teams").select("team_id,group_number").eq("edition_id",id)),
      query(supabase.from("matches").select("id,match_date,kickoff,match_round,group_number,home_id,away_id,status,venue_name,locked_at,clock_started_at,clock_elapsed_seconds").eq("edition_id",id)),
      query(supabase.from("tournament_knockout_rules").select("config").eq("edition_id",id).maybeSingle())
    ]);
    const groups=new Map();for(const team of teams||[])groups.set(Number(team.group_number),(groups.get(Number(team.group_number))||0)+1);
    const sizes=[...groups.values()],groupCount=groups.size,teamCount=sizes[0]||0;
    const valid=groupCount>0&&teamCount>=2&&groupCount*teamCount>=4&&sizes.every(n=>n===teamCount)&&Array.from({length:groupCount},(_,i)=>i+1).every(g=>groups.has(g));
    const knockout=(matches||[]).filter(m=>m.group_number==null);
    const locked=knockout.some(m=>m.home_id||m.away_id||m.status!=="scheduled"||m.locked_at||m.clock_started_at||m.clock_elapsed_seconds);
    const data={id,groupCount,teamCount,valid,knockout,locked,rule:rule?.config||null};
    const config=data.rule;
    const next=config?{...config,slots:config.slots.map(s=>{const match=knockout.find(m=>m.id===s.matchId);return {...s,date:match?.match_date||"",kickoff:match?.kickoff||"",venue:match?.venue_name||""};})}:null;
    return {data,next};
  },[]);
  useEffect(()=>{
    let active=true;setLoaded(null);setDraft(null);setError("");
    if(open&&editionId)loadEdition(editionId).then(({data,next})=>{if(active){setLoaded(data);setDraft(next);setStage(next?.entrants??null);}}).catch(e=>active&&setError(e.message));
    return ()=>{active=false;};
  },[open,editionId,loadEdition]);

  async function createEdition(){
    if(!label.trim())return setError("Enter a season label.");
    setBusy(true);setError("");setMessage("");
    try{
      if(adopt&&!window.confirm("Attach every currently unassigned match of this competition to the new edition? Existing dates, teams and scores will remain unchanged."))return;
      const id=await query(supabase.rpc("create_knockout_edition",{p_competition:competition.id,p_label:label.trim(),p_adopt_legacy:adopt}));
      await loadEditions();setEditionId(id);setLabel("");setAdopt(false);setMessage("Edition created from the current team registrations.");
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const edition=editions.find(e=>e.id===editionId);
  const locked=Boolean(loaded?.locked||edition?.completed);
  function generate(entrants,bronze,wildcardCount,wildcardRank){
    if(!loaded?.valid)return;
    if(draft&& !window.confirm("Replace the unsaved bracket draft? Saved database fixtures will not change until you save."))return;
    const next=createDraft({entrants,groupCount:loaded.groupCount,teamCount:loaded.teamCount,bronze,wildcardCount,wildcardRank,matches:loaded.knockout,stageOf});
    setDraft(next);setStage(entrants);setMessage("");setError("");
  }
  function editSlot(code,values){setDraft(d=>({...d,slots:d.slots.map(s=>s.code===code?{...s,...values}:s)}));}
  function editWildcard(values){setDraft(d=>({...d,wildcard:{...d.wildcard,...values}}));}
  async function save(){
    setBusy(true);setError("");setMessage("");
    try{
      validateDraft(draft);
      if(!window.confirm("Save these qualification rules and knockout fixture links? Any new fixture slots shown in the draft will be created."))return;
      await query(supabase.rpc("save_tournament_knockout_rules",{p_edition:editionId,p_config:draft}));
      const {data,next}=await loadEdition(editionId);setLoaded(data);setDraft(next);setStage(next.entrants);setMessage("Progression saved. Confirmed qualifiers will be assigned automatically.");
    }catch(e){setError(e.message);}finally{setBusy(false);}
  }
  const max=loaded?loaded.groupCount*loaded.teamCount:0;
  const combinations=draft?.wildcard.count&&draft.wildcard.mode==="matrix"?groupCombinations(draft.groupCount,draft.wildcard.count):[];
  return <section className={`${styles.knockout} ${standalone ? styles.panel : ""}`} style={standalone ? undefined : {...box,marginTop:18}}>
    {standalone ? <h2>Knockout progression</h2> : <button type="button" style={{...secondary,width:"100%",textAlign:"left"}} aria-expanded={open} onClick={()=>setOpen(v=>!v)}>Knockout progression {open?"▴":"▾"}</button>}
    {open&&<div style={{marginTop:12}}>
      <Field label="Tournament edition"><select style={input} value={editionId} disabled={busy} onChange={e=>{setMessage("");setEditionId(e.target.value);}}><option value="">Select edition</option>{editions.map(e=><option key={e.id} value={e.id}>{e.label}{e.completed?" (completed)":""}</option>)}</select></Field>
      <details style={{marginTop:12}}>
        <summary style={{cursor:"pointer",fontSize:13}}>Create new edition</summary>
        <p style={statusText}>Copies the teams and groups currently registered in this competition. Save the group registrations first.</p>
        <Field label="Season label"><input style={input} value={label} onChange={e=>setLabel(e.target.value)} placeholder="Edition label"/></Field>
        {!editions.length&&<label style={{display:"flex",gap:8,fontSize:12,margin:"10px 0"}}><input type="checkbox" checked={adopt} onChange={e=>setAdopt(e.target.checked)}/>Attach existing unassigned fixtures (first edition only)</label>}
        <button type="button" style={{...secondary,marginTop:8}} onClick={createEdition} disabled={busy}>Create edition</button>
      </details>
      {loaded&&!loaded.valid&&<p style={statusText}>This edition needs equal-sized registered groups numbered consecutively before a standard knockout bracket can be configured.</p>}
      {loaded?.valid&&<div style={{marginTop:12}}>
        <p style={statusText}>{loaded.groupCount} groups · {loaded.teamCount} teams per group{loaded.rule?" · Automatic progression enabled":""}</p>
        {locked&&<p style={{...statusText,color:"var(--co-warning)"}}>Rules locked: an official knockout participant or result already exists. Existing matches and assignments are protected.</p>}
        {!draft&&!locked&&<div style={columns}>{entrantOptions.filter(n=>n<=max).map(n=><button key={n} style={secondary} type="button" onClick={()=>generate(n,n>=4)}>Configure {n} qualifiers</button>)}</div>}
        {draft&&<>
          {!locked&&<details style={box}><summary style={{cursor:"pointer",fontSize:13}}>Bracket format and best-ranked qualifiers</summary>
            <div style={{...columns,marginTop:10}}>
              <Field label="Knockout teams"><select style={input} value={draft.entrants} onChange={e=>generate(+e.target.value,draft.slots.some(s=>s.size===0))}>{entrantOptions.filter(n=>n<=max).map(n=><option key={n}>{n}</option>)}</select></Field>
              <Field label="Best-ranked qualifiers"><select style={input} value={draft.wildcard.count} onChange={e=>editWildcard({count:+e.target.value,matrix:{}})}>{Array.from({length:Math.min(draft.groupCount,draft.entrants)+1},(_,i)=><option key={i}>{i}</option>)}</select></Field>
              {!!draft.wildcard.count&&<><Field label="Group position compared"><select style={input} value={draft.wildcard.rank} onChange={e=>editWildcard({rank:+e.target.value,matrix:{}})}>{Array.from({length:draft.teamCount},(_,i)=><option key={i+1}>{i+1}</option>)}</select></Field><Field label="Best-ranked pairing method"><select style={input} value={draft.wildcard.mode} onChange={e=>editWildcard({mode:e.target.value})}><option value="rank">By ranking</option><option value="matrix">By qualifying groups</option></select></Field></>}
            </div>
            {draft.entrants>=4&&<label style={{display:"flex",gap:8,marginTop:10,fontSize:13}}><input type="checkbox" checked={draft.slots.some(s=>s.size===0)} onChange={e=>generate(draft.entrants,e.target.checked,draft.wildcard.count,draft.wildcard.rank)}/>Third-place playoff</label>}
            <p style={statusText}>Points, goal difference and goals scored determine ranking. Exact unresolved ties require an official ruling.</p>
          </details>}
          {draft.wildcard.count>0&&draft.wildcard.mode==="matrix"&&<details style={box}><summary style={{fontSize:13,cursor:"pointer"}}>Qualifying-group combinations</summary>
            {!combinations?<p style={statusText}>Too many combinations. Choose the ranking method instead.</p>:combinations.map(key=><div key={key} style={{...columns,marginTop:10}}>
              {Array.from({length:draft.wildcard.count},(_,i)=><Field key={i} label={`Groups ${key} · qualifier ${i+1}`}><select disabled={locked} style={input} value={draft.wildcard.matrix[key]?.[i]||""} onChange={e=>{const matrix={...draft.wildcard.matrix};const a=[...(matrix[key]||Array(draft.wildcard.count).fill(""))];a[i]=e.target.value;matrix[key]=a;editWildcard({matrix});}}><option value="">Select group</option>{key.split(",").map(g=><option key={g} value={g+draft.wildcard.rank}>Group {g}</option>)}</select></Field>)}
            </div>)}
          </details>}
          <Field label="Knockout round"><select style={{...input,marginTop:10}} value={stage??draft.entrants} onChange={e=>setStage(+e.target.value)}>{[...new Set(draft.slots.map(s=>s.size))].map(n=><option key={n} value={n}>{stageName(n)}</option>)}</select></Field>
          {draft.slots.filter(s=>s.size===(stage??draft.entrants)).map(s=><div key={s.code} style={box}>
            <strong>{s.code}</strong>
            <div style={{...columns,marginTop:8}}>
              <Field label="Home qualifies from"><select style={input} value={s.home} disabled={locked} onChange={e=>editSlot(s.code,{home:e.target.value})}><option value="">Select source</option>{sourceOptions(draft,s).map(v=><option key={v} value={v}>{sourceLabel(v)}</option>)}</select></Field>
              <Field label="Away qualifies from"><select style={input} value={s.away} disabled={locked} onChange={e=>editSlot(s.code,{away:e.target.value})}><option value="">Select source</option>{sourceOptions(draft,s).map(v=><option key={v} value={v}>{sourceLabel(v)}</option>)}</select></Field>
            </div>
            <div style={{marginTop:8}}><Field label="Fixture"><select style={input} disabled={locked} value={s.matchId||""} onChange={e=>editSlot(s.code,{matchId:e.target.value||null})}><option value="">Create new placeholder fixture</option>{loaded.knockout.filter(m=>stageOf(m)===s.size).map(m=><option key={m.id} value={m.id}>{fixtureLabel(m,teams)}</option>)}</select></Field></div>
            {!s.matchId&&<div style={{...columns,marginTop:8}}>
              <Field label="Match date"><input type="date" style={input} value={s.date} disabled={locked} onChange={e=>editSlot(s.code,{date:e.target.value})}/></Field>
              <Field label="Kick-off (optional)"><input type="time" style={input} value={s.kickoff} disabled={locked} onChange={e=>editSlot(s.code,{kickoff:e.target.value})}/></Field>
              <Field label="Venue (optional)"><input style={input} value={s.venue} disabled={locked} onChange={e=>editSlot(s.code,{venue:e.target.value})}/></Field>
            </div>}
          </div>)}
          {!locked&&<button type="button" style={{...button,marginTop:12}} onClick={save} disabled={busy}>{busy?"Saving…":"Save automatic progression"}</button>}
        </>}
      </div>}
      {error&&<p role="alert" style={{color:"var(--co-danger)",fontSize:13}}>{error}</p>}{message&&<p role="status" style={{color:"var(--co-accent)",fontSize:13}}>{message}</p>}
    </div>}
  </section>;
}
