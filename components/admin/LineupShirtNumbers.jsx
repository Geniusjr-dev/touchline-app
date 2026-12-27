"use client";

import { lineupPlayerIds } from "@/lib/match-lineup-management.mjs";

export default function LineupShirtNumbers({ lineup, squad, onChange, disabled }) {
  const playerById = Object.fromEntries(squad.map((player) => [player.id, player]));
  const selected = lineupPlayerIds(lineup);
  if (!selected.length) return null;
  return <details style={{ marginTop: 16, minWidth: 0 }} onInvalid={(event) => { event.currentTarget.open = true; }}>
    <summary style={{ fontWeight: 750, fontSize: "var(--type-body)", padding: "10px 0", cursor: "pointer" }}>Match shirt numbers (optional)</summary>
    <fieldset disabled={disabled} style={{ minWidth: 0 }}>
      <p style={{ color: "var(--admin-muted, #8E939B)", fontSize: "var(--type-caption)", marginBottom: 8 }}>Leave any or all numbers blank. Enter numbers for this match only if you have them.</p>
      <div style={{ display: "grid", gap: 5 }}>
        {selected.map((id) => <label key={id} style={{ display: "grid", gridTemplateColumns: "minmax(0, 1fr) 64px", alignItems: "center", gap: 12 }}>
          <span style={{ overflowWrap: "anywhere" }}>{playerById[id]?.name || "Player"}</span>
          <input type="number" min="1" max="99" step="1" inputMode="numeric" aria-label={`Shirt number for ${playerById[id]?.name || "player"}`} value={lineup.numbers?.[id] ?? ""} onChange={(event) => onChange(id, event.target.value)} placeholder="No." style={{ width: "100%", minHeight: 40, padding: "5px 8px", borderRadius: 7, background: "var(--admin-inset, #161719)", color: "var(--admin-text, #FFF)", border: "1px solid var(--admin-border, #3A3E44)", textAlign: "center", fontVariantNumeric: "tabular-nums" }} />
        </label>)}
      </div>
    </fieldset>
  </details>;
}
