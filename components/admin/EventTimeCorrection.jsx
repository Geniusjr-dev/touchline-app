"use client";
import { useState } from "react";
import { EVENT_PERIOD_LABELS, eventTimeCorrectionDraft, eventTimeCorrectionPeriods, parseEventTimeCorrection } from "@/lib/event-time-correction.mjs";

export default function EventTimeCorrection({ event, match, eventLabel, teamName, currentMinute, busy, saveError, onCancel, onSave }) {
  const initial = eventTimeCorrectionDraft(event, match);
  const [period, setPeriod] = useState(initial.period);
  const [minute, setMinute] = useState(initial.minute);
  const [validationError, setValidationError] = useState("");
  const options = eventTimeCorrectionPeriods(match);
  const timing = parseEventTimeCorrection(match, period, minute);
  const unchanged = !timing.error && timing.period === Number(event.period || 1)
    && timing.displayMinute === Number(event.display_minute ?? event.minute ?? 1);

  function submit(e) {
    e.preventDefault();
    if (busy || unchanged) return;
    if (timing.error) { setValidationError(timing.error); return; }
    onSave(timing);
  }

  return <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.72)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50, padding: 20 }} onClick={() => !busy && onCancel()}>
    <form onSubmit={submit} role="dialog" aria-modal="true" aria-label="Revise event time" className="tl-join-panel" style={{ width: "100%", maxWidth: 390, margin: 0, maxHeight: "90dvh", overflowY: "auto", padding: 18 }} onClick={e => e.stopPropagation()}>
      <strong style={{ fontSize: "var(--type-subheading)" }}>Revise event time</strong>
      <p>{currentMinute} · {eventLabel} · {teamName}{event.player ? ` · ${event.player}` : ""}</p>
      <p>Change the half and official match minute. The event, score and statistics are kept.</p>
      <fieldset disabled={busy}>
        <label>Playing period
          <select value={period} onChange={e => { setPeriod(Number(e.target.value)); setMinute(""); setValidationError(""); }}>
            {!options.includes(period) && <option value={period} disabled>Select the correct period</option>}
            {options.map(value => <option key={value} value={value}>{EVENT_PERIOD_LABELS[value]}</option>)}
          </select>
        </label>
        <label>Match minute
          <input autoFocus inputMode="text" value={minute} onChange={e => { setMinute(e.target.value); setValidationError(""); }} placeholder="12 or 35+2" />
        </label>
        <p>Use added time notation for stoppage time. If the live clock is wrong, correct the event time first, then adjust the clock.</p>
        {validationError && <p role="alert">{validationError}</p>}
        {saveError && <p role="alert" style={{ color: "var(--admin-text)" }}>{saveError}</p>}
        <button type="submit" className="admin-primary-button" disabled={busy || unchanged || Boolean(timing.error)}>{busy ? "Saving…" : "Save corrected time"}</button>
        <button type="button" disabled={busy} onClick={onCancel}>Cancel</button>
      </fieldset>
    </form>
  </div>;
}
