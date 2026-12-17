"use client";
import { useState } from "react";
import { chronologicalEvents, earlierEventTime, historicalEventFits, joinClock, periodBounds } from "@/lib/join-live.mjs";
import { elapsedSeconds } from "@/lib/db";

const TYPES = {goal:"Goal",yellow:"Yellow card",red:"Red card",miss:"Missed penalty",sub:"Substitution"};
const blank = {type:"goal",side:"home",period:1,minute:"",playerId:"",otherId:"",goalType:"normal_goal",cardType:"straight_red",recipientType:"player",quickName:"",quickNumber:"",quickAssist:""};
const durationFor = (m) => Number(m.competition?.match_duration_minutes || 90);
const extraFor = (m) => Number(m.competition?.extra_time_minutes || 30);
function clockFields(total) { return [String(Math.floor(total/60)),String(total%60).padStart(2,"0")]; }
function Players({label,players,value,onChange,required=false}) {
  return <label>{label}<select value={value} onChange={e=>onChange(e.target.value)}><option value="">{required?"Select player":"Not recorded"}</option>{players.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>;
}
function ClockFields({minutes,seconds,setMinutes,setSeconds,example}) {
  return <div className="tl-join-grid"><label>Match clock (minutes)<input inputMode="text" value={minutes} placeholder={example} onChange={e=>setMinutes(e.target.value)} /></label><label>Seconds<input inputMode="numeric" value={seconds} onChange={e=>setSeconds(e.target.value)} /></label></div>;
}
export default function JoinMatchInProgress({match,home,away,squads,savedLineups={},busy,onPublish,onCancel}) {
  const duration=durationFor(match), extra=extraFor(match), half=duration/2;
  const [stage,setStage]=useState("1");
  const [minutes,setMinutes]=useState("");
  const [seconds,setSeconds]=useState("00");
  const [draft,setDraft]=useState([]);
  const [event,setEvent]=useState(blank);
  const [notice,setNotice]=useState("");
  const [editing,setEditing]=useState(false);
  const period=stage==="2"?2:1;
  const elapsed=joinClock(duration,extra,period,minutes,seconds,stage==="ht");
  const valid=elapsed!==null && draft.every(e=>historicalEventFits(e,period,elapsed));
  const teamName=(side)=>side==="home"?home.name:away.name;
  const ownSquad=squads[event.side==="home"?match.home_id:match.away_id]||[];
  const otherSquad=squads[event.side==="home"?match.away_id:match.home_id]||[];
  const ownId=event.side==="home"?match.home_id:match.away_id;
  const otherId=event.side==="home"?match.away_id:match.home_id;
  const quickTeam=id=>Boolean(match.competition?.allow_event_players&&!savedLineups[id]?.starters?.some(Boolean)&&!savedLineups[id]?.substitutes?.length);
  const allowQuick=event.type!=="sub"&&event.recipientType!=="team_official"&&quickTeam(event.type==="goal"&&event.goalType==="own_goal"?otherId:ownId);
  const playerPool=event.type==="goal"&&event.goalType==="own_goal"?otherSquad:ownSquad;
  const update=(key,value)=>{setNotice("");setEvent(prev=>({...prev,[key]:value,...(["type","side","goalType","recipientType"].includes(key)?{playerId:"",otherId:"",quickName:"",quickNumber:"",quickAssist:""}:{}),...(key==="type"?{goalType:"normal_goal",cardType:"straight_red",recipientType:"player"}:{})}));};
  function chooseStage(value){setStage(value);setNotice("");const [m,s]=clockFields(value==="1"?0:duration*30);setMinutes(value==="ht"?m:"");setSeconds(value==="ht"?s:"00");setEvent(prev=>({...prev,period:value==="2"?2:1,minute:""}));}
  function add(){
    const timing=earlierEventTime(duration,event.period,event.minute);
    if(!timing || timing.period>period || (elapsed!==null && !historicalEventFits(timing,period,elapsed))){setNotice("Enter an earlier event minute within the selected match time.");return;}
    if(event.type==="sub"&&(!event.playerId||!event.otherId||event.playerId===event.otherId)){setNotice("Select two different substitution players.");return;}
    if(event.otherId&&event.otherId===event.playerId){setNotice("Select a different second player.");return;}
    if(draft.length>=150){setNotice("A maximum of 150 earlier events can be entered.");return;}
    if(event.quickName.trim() && (!allowQuick || event.quickName.trim().length<2 || (event.quickNumber!=="" && (!Number.isInteger(Number(event.quickNumber))||Number(event.quickNumber)<1||Number(event.quickNumber)>99)))){setNotice("Enter a valid player name and optional shirt number.");return;}
    if(event.quickAssist.trim() && (!quickTeam(ownId) || (!event.playerId&&!event.quickName.trim()) || event.quickAssist.trim().length<2)){setNotice("Enter a valid assister and scorer.");return;}
    const next={...event,...timing,quickName:event.quickName.trim(),quickAssist:event.quickAssist.trim(),playerName:playerPool.find(p=>p.id===event.playerId)?.name||event.quickName.trim(),otherName:ownSquad.find(p=>p.id===event.otherId)?.name||event.quickAssist.trim()};
    setDraft(old=>[...old,next]);setEditing(false);setEvent({...blank,period});setNotice("");
  }
  async function publish(){if(!valid||busy||editing)return;setNotice("");await onPublish({period,elapsedSeconds:elapsed,halfTime:stage==="ht",events:chronologicalEvents(draft)});}
  return <div className="tl-join-panel">
    <div className="tl-join-heading"><strong>Join match in progress</strong><button type="button" disabled={busy} onClick={()=>{if(!draft.length&&!editing||window.confirm("Discard the unsaved earlier events?"))onCancel();}}>Cancel</button></div>
    <p>Record missed events privately, then set the actual clock immediately before going live.</p>
    <fieldset disabled={busy}>
      <label>Current period<select value={stage} onChange={e=>chooseStage(e.target.value)}><option value="1">First half</option><option value="ht">Half-time</option><option value="2">Second half</option></select></label>
      <ClockFields minutes={minutes} seconds={seconds} setMinutes={setMinutes} setSeconds={setSeconds} example={`15 or ${stage==="2"?duration:half}+2`} />
      <p>Use the full match clock, not minutes since the second half began. Half-time is at {half} minutes.</p>
      <div className="tl-join-score"><span>{home.name}</span><strong>{draft.filter(e=>e.type==="goal"&&e.side==="home").length} - {draft.filter(e=>e.type==="goal"&&e.side==="away").length}</strong><span>{away.name}</span></div>
      <div className="tl-join-heading"><strong>Earlier events ({draft.length})</strong>{!editing&&<button type="button" onClick={()=>{setEvent({...blank,period});setEditing(true);setNotice("");}}>+ Add event</button>}</div>
      {chronologicalEvents(draft).map((e,i)=><div key={i} className="tl-join-event"><span><strong>{e.minute}′ · {TYPES[e.type]}</strong><small>{teamName(e.side)} · {e.period===1?"First half":"Second half"}{e.playerName?` · ${e.playerName}`:""}{e.otherName?` / ${e.otherName}`:""}</small></span><button type="button" aria-label={`Remove ${e.minute} minute ${TYPES[e.type]}`} onClick={()=>setDraft(old=>old.filter(x=>x!==e))}>Remove</button></div>)}
      {!draft.length&&!editing&&<p>No earlier events entered.</p>}
      {editing&&<div className="tl-join-edit">
        <div className="tl-join-grid"><label>Event<select value={event.type} onChange={e=>update("type",e.target.value)}>{Object.entries(TYPES).map(([v,l])=><option key={v} value={v}>{l}</option>)}</select></label><label>{event.type==="goal"?"Scoring team":"Team"}<select value={event.side} onChange={e=>update("side",e.target.value)}><option value="home">{home.name}</option><option value="away">{away.name}</option></select></label></div>
        <div className="tl-join-grid"><label>Event period<select value={event.period} onChange={e=>update("period",Number(e.target.value))}><option value={1}>First half</option>{period===2&&<option value={2}>Second half</option>}</select></label><label>Event minute<input value={event.minute} placeholder={`6 or ${event.period===1?half:duration}+2`} onChange={e=>update("minute",e.target.value)}/></label></div>
        {event.type==="goal"&&<label>Goal type<select value={event.goalType} onChange={e=>update("goalType",e.target.value)}><option value="normal_goal">Normal goal</option><option value="penalty">Penalty goal</option><option value="free_kick">Direct free kick</option><option value="own_goal">Own goal</option></select></label>}
        {event.type==="red"&&<label>Card type<select value={event.cardType} onChange={e=>update("cardType",e.target.value)}><option value="straight_red">Straight red</option><option value="second_yellow">Second yellow</option></select></label>}
        {["red","yellow"].includes(event.type)&&<label>Recipient<select value={event.recipientType} onChange={e=>update("recipientType",e.target.value)}><option value="player">Player</option><option value="team_official">Team official</option></select></label>}
        {event.recipientType!=="team_official"&&<Players label={event.type==="sub"?"Player on":event.type==="goal"?"Scorer":"Player"} players={playerPool} value={event.playerId} onChange={v=>{update("playerId",v);update("quickName","");update("quickNumber","");if(v===event.otherId)update("otherId","");}} required={event.type==="sub"}/>}
        {allowQuick&&<><label>Or enter a new player name<input value={event.quickName} maxLength={100} onChange={e=>{update("quickName",e.target.value);update("playerId","");}} /></label>{event.quickName.trim()&&<label>Shirt number (optional)<input type="number" min="1" max="99" value={event.quickNumber} onChange={e=>update("quickNumber",e.target.value)} /></label>}</>}
        {(event.type==="sub"||event.type==="goal"&&event.goalType==="normal_goal")&&<Players label={event.type==="sub"?"Player off":"Assist"} players={ownSquad.filter(p=>p.id!==event.playerId)} value={event.otherId} onChange={v=>{update("otherId",v);update("quickAssist","");}} required={event.type==="sub"}/>}
        {event.type==="goal"&&event.goalType==="normal_goal"&&quickTeam(ownId)&&<label>Or enter a new assister<input value={event.quickAssist} maxLength={100} onChange={e=>{update("quickAssist",e.target.value);update("otherId","");}} /></label>}
        <div className="tl-join-actions"><button type="button" onClick={()=>{setEditing(false);setNotice("");}}>Discard event</button><button type="button" className="admin-primary-button" onClick={add}>Save earlier event</button></div>
      </div>}
      {notice&&<p role="alert">{notice}</p>}
      {!valid&&<p role="status">{elapsed===null?"Enter the current match time before publishing.":"An earlier event is after the selected match time. Correct it before publishing."}</p>}
      <button type="button" className="admin-primary-button" disabled={!valid||editing||busy} onClick={publish}>{busy?"Publishing…":stage==="ht"?"Publish at half-time":`Go live from ${minutes}:${seconds.padStart(2,"0")}`}</button>
    </fieldset>
  </div>;
}

export function ResyncMatchClock({match,busy,onSave}) {
  const duration=durationFor(match), extra=extraFor(match), period=Number(match.current_period||1);
  const [open,setOpen]=useState(false),[minutes,setMinutes]=useState(""),[seconds,setSeconds]=useState("00");
  const [openedPeriod,setOpenedPeriod]=useState(period);
  const elapsed=joinClock(duration,extra,period,minutes,seconds);
  const bounds=periodBounds(duration,extra,period);
  function show(){const [m,s]=clockFields(elapsedSeconds(match));setMinutes(m);setSeconds(s);setOpenedPeriod(period);setOpen(true);}
  return <div className="tl-join-panel"><div className="tl-join-heading"><strong>Match clock</strong><button type="button" disabled={busy} onClick={open?()=>setOpen(false):show}>{open?"Cancel":"Adjust clock"}</button></div>{open&&<fieldset disabled={busy}>
    <p>Enter the actual match time. Scores and events will not change.</p>
    <ClockFields minutes={minutes} seconds={seconds} setMinutes={setMinutes} setSeconds={setSeconds} example={`${bounds?.end/60}+2`}/>
    <button type="button" className="admin-primary-button" disabled={elapsed===null||openedPeriod!==period||busy} onClick={async()=>{if(await onSave(period,elapsed))setOpen(false);}}>Synchronise clock</button>
    {openedPeriod!==period&&<p role="alert">The period changed. Close and reopen the clock controls.</p>}
  </fieldset>}</div>;
}
