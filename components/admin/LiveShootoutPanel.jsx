"use client";

import { useState } from "react";
import { shootoutProgress } from "@/lib/live-shootout.mjs";
import { supabase } from "@/lib/supabase";

export default function LiveShootoutPanel({ match, home, away, onSaved }) {
  const [firstSide, setFirstSide] = useState("home");
  const [pending, setPending] = useState(false);
  const [taker, setTaker] = useState("");
  const [error, setError] = useState("");
  const state = match.live_shootout;
  const progress = state ? shootoutProgress(state) : null;
  const nextTeam = progress?.nextSide === "away" ? away : home;
  const button = "rounded-lg bg-white/10 px-4 py-2 font-bold disabled:opacity-50";

  async function record(action) {
    setPending(true);
    setError("");
    try {
      const result = await supabase.rpc("record_shootout_action_v2", {
        p_match_id: match.id, p_action: action, p_first_side: firstSide, p_expected: state ?? null, p_taker: ["goal", "miss"].includes(action) ? taker.trim() || null : null,
      });
      if (result.error) throw result.error;
      if (["goal", "miss", "undo", "cancel"].includes(action)) setTaker("");
      onSaved(result.data, action);
    } catch (failure) {
      setError(failure.message || "Could not update the shootout.");
    } finally {
      setPending(false);
    }
  }

  return <section className="mb-4 space-y-3 rounded-xl border border-white/15 p-4">
    <h2 className="text-lg font-bold">Penalty shootout</h2>
    {progress && <div aria-live="polite">
      <p className="font-bold">{home} {progress.homeScore} - {progress.awayScore} {away}</p>
      <p>{state.complete ? "Shootout result confirmed" : progress.decisive ? "Winner decided. Confirm the result." : `Next kick: ${nextTeam}`}</p>
    </div>}
    {!state && <label className="block">First kick
      <select className="ml-2 rounded bg-slate-800 px-2 py-1 text-white" value={firstSide} disabled={pending} onChange={(event) => setFirstSide(event.target.value)}>
        <option value="home">{home}</option>
        <option value="away">{away}</option>
      </select>
    </label>}
    {state && !state.complete && !progress.decisive && <label className="block text-sm">Penalty taker (optional)
      <input className="mt-1 block w-full rounded-lg border px-3 py-2" style={{ background: "var(--admin-inset)", color: "var(--admin-text)", borderColor: "var(--admin-divider)" }}
        value={taker} disabled={pending} maxLength={100} placeholder="Leave blank if unknown" onChange={event => setTaker(event.target.value)} />
    </label>}
    <div className="flex flex-wrap gap-2">
      {!state && <button type="button" className={button} disabled={pending} onClick={() => record("start")}>Start shootout</button>}
      {state && !state.complete && <>
        <button type="button" className={button} disabled={pending || progress.decisive} onClick={() => record("goal")}>Scored</button>
        <button type="button" className={button} disabled={pending || progress.decisive} onClick={() => record("miss")}>Missed</button>
        <button type="button" className={button} disabled={pending || !state.kicks.length} onClick={() => record("undo")}>Undo last kick</button>
        {!state.kicks.length && <button type="button" className={button} disabled={pending} onClick={() => record("cancel")}>Reset first kicker</button>}
        {progress.decisive && <button type="button" className={button} disabled={pending} onClick={() => record("finish")}>Confirm shootout result</button>}
      </>}
    </div>
    {error && <p role="alert" className="text-red-400">{error}</p>}
  </section>;
}
