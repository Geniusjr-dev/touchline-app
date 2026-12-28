import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {runInNewContext} from "node:vm";
import {EVENT_TIME_TYPES,eventTimeCorrectionPeriods,eventTimeCorrectionDraft,parseEventTimeCorrection} from "../lib/event-time-correction.mjs";

const match={status:"live",current_period:2,competition:{match_duration_minutes:70,extra_time_minutes:30}};
const goal={id:"goal",type:"goal",side:"away",period:2,minute:47,display_minute:47,elapsed_seconds:2794};
assert.deepEqual(EVENT_TIME_TYPES,["goal","yellow","red","miss","sub"]);
assert.deepEqual(eventTimeCorrectionPeriods(match),[1,2]);
assert.deepEqual(eventTimeCorrectionDraft(goal,match),{period:2,minute:"47"});
assert.deepEqual(parseEventTimeCorrection(match,1,"12"),{period:1,displayMinute:12,elapsedSeconds:661});
assert.deepEqual(parseEventTimeCorrection(match,1,"35+2"),{period:1,displayMinute:37,elapsedSeconds:2161});
assert.deepEqual(parseEventTimeCorrection(match,2,"37"),{period:2,displayMinute:37,elapsedSeconds:2161});
assert.equal(parseEventTimeCorrection(match,1,"37").error!==undefined,true);
assert.equal(parseEventTimeCorrection(match,2,"12").error!==undefined,true);
assert.equal(parseEventTimeCorrection(match,1,"35+46").error!==undefined,true);
assert.equal(parseEventTimeCorrection(match,1,"35+0").error!==undefined,true);
assert.equal(parseEventTimeCorrection(match,1,"0").error!==undefined,true);
assert.equal(parseEventTimeCorrection(match,1,"").error!==undefined,true);
assert.deepEqual(eventTimeCorrectionDraft({period:1,display_minute:37},match),{period:1,minute:"35+2"});
assert.deepEqual(eventTimeCorrectionPeriods({...match,status:"ht",current_period:1}),[1]);
assert.deepEqual(eventTimeCorrectionPeriods({...match,status:"ft",current_period:2}),[1,2]);
assert.deepEqual(eventTimeCorrectionPeriods({...match,status:"ft",current_period:0}),[1,2]);
assert.deepEqual(eventTimeCorrectionPeriods({...match,status:"scheduled",current_period:0}),[]);
assert.deepEqual(eventTimeCorrectionPeriods({...match,status:"cancelled"}),[]);
assert.equal(parseEventTimeCorrection({...match,current_period:1},2,"36").error!==undefined,true);
const extra={status:"et_live",current_period:4,competition:{match_duration_minutes:90,extra_time_minutes:30}};
assert.deepEqual(eventTimeCorrectionPeriods(extra),[1,2,3,4]);
assert.deepEqual(parseEventTimeCorrection(extra,3,"105+2"),{period:3,displayMinute:107,elapsedSeconds:6361});
assert.deepEqual(parseEventTimeCorrection(extra,4,"106"),{period:4,displayMinute:106,elapsedSeconds:6301});
assert.deepEqual(parseEventTimeCorrection(extra,4,"120+4"),{period:4,displayMinute:124,elapsedSeconds:7381});

const read=p=>readFileSync(new URL(`../${p}`,import.meta.url),"utf8").replace(/\r\n/g,"\n");
const page=read("app/admin/match/[id]/page.jsx"), panel=read("components/admin/EventTimeCorrection.jsx"), db=read("lib/db.js"), sql=read("supabase/045_event_time_corrections.sql");
assert.equal((page.match(/onReviseTime=\{openEventTimeCorrection\}/g)||[]).length,2);
assert.match(page,/const canCorrectEventTime = m.status === "ft" \? role === "admin" : canCorrect/);
assert.match(page,/correctMatchEventTime\(pending.event, timing\), true/);
assert.match(page,/pending\?\.type === "event_time_correction"/);
assert.match(page,/onClick=\{\(\) => onReviseTime\(event\)\}/);
assert.match(panel,/Playing period/);
assert.match(panel,/Save corrected time/);
assert.match(panel,/const unchanged = !timing.error/);
assert.match(panel,/if \(busy \|\| unchanged\) return/);
const fn=runInNewContext(db.slice(db.indexOf("export const correctMatchEventTime"),db.indexOf("export async function getMatchRaw")).replace("export const","const")+"\ncorrectMatchEventTime",{
  supabase:{rpc:(name,args)=>JSON.parse(JSON.stringify({name,args}))}
});
assert.deepEqual(fn(goal,parseEventTimeCorrection(match,1,"12")),{
  name:"correct_match_event_time",
  args:{p_event_id:"goal",p_period:1,p_display_minute:12,p_expected_period:2,p_expected_display_minute:47,p_expected_minute:47,p_expected_elapsed_seconds:2794}
});
assert.match(sql,/public.can_score_match\(v_match_id\)/);
assert.match(sql,/from public.matches where id=v_match_id for update/);
assert.match(sql,/from public.events where id=p_event_id and match_id=v_match_id[\s\S]*?for update/);
assert.match(sql,/Only an administrator can revise event times after full time/);
assert.match(sql,/v_match.status not in \('live','ht','et_live','et_ht'\)/);
for(const col of ["period","display_minute","minute","elapsed_seconds"]) assert.ok(sql.includes(`v_old.${col} is distinct from p_expected_${col}`));
assert.match(sql,/p_period not between 1 and v_last/);
assert.match(sql,/v_elapsed := greatest\(v_start\+1,\(p_display_minute-1\)\*60\+1\)/);
assert.match(sql,/v_elapsed>v_clock and \(p_period,v_elapsed\)>\(v_old_period,v_old_elapsed\)/);
assert.match(sql,/v_lineup_conflict/);
assert.match(sql,/public.match_tactical_swaps/);
assert.match(sql,/public.match_lineup_membership/);
assert.match(sql,/v_old.type='goal' and v_crosses_goal and not v_score_complete/);
assert.match(sql,/v_score_complete := v_home_goals=coalesce\(v_match.home_score,0\) and v_away_goals=coalesce\(v_match.away_score,0\)/);
assert.match(sql,/update public.events set period=p_period, minute=p_display_minute,\s*display_minute=p_display_minute, elapsed_seconds=v_elapsed/);
assert.match(sql,/if v_score_complete then[\s\S]*update public.events e set home_score_after=running.hs,away_score_after=running.aws/);
assert.doesNotMatch(sql,/update public\.(?:matches|match_statistics|match_lineups|match_tactical_swaps)|delete from|insert into public.events/);
assert.match(sql,/'match.event.time_revised'/);
assert.match(sql,/revoke all on function public.correct_match_event_time.*from public,anon/);
assert.match(sql,/grant execute on function public.correct_match_event_time.*to authenticated/);
console.log("Event time corrections: official minutes and stoppage time, 70/90-minute and extra-time periods, live and completed permissions, stale event protection, safe lineup chronology, conditional running scores and both event lists passed.");
