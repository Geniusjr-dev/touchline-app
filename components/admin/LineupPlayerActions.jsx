"use client";

import { useState } from "react";
import CaptainBadge from "@/components/CaptainBadge";

const actionStyle = { minHeight: 44, borderRadius: 8, padding: "8px 12px", fontWeight: 750, fontSize: "var(--type-label, 13px)", background: "var(--admin-card, #161719)", color: "var(--admin-text, #fff)", border: "1px solid var(--admin-divider, #3A3E44)" };
const playerLabel = (player) => [player.number, player.display_name || player.displayName || player.name].filter(Boolean).join(" ");

export default function LineupPlayerActions({ player, isCaptain, canCaptain, substitutes = [], swaps = [], disabled, onCaptain, onSubstitute, onSwap, onCancel, substituteLabel = "Choose replacement" }) {
  const [mode, setMode] = useState(null);
  const [target, setTarget] = useState("");
  const candidates = mode === "sub" ? substitutes : swaps;
  const validTarget = candidates.some((candidate) => candidate.id === target);
  function chooseMode(next) {
    setMode(next);
    setTarget("");
  }
  function confirm() {
    if (disabled || !validTarget) return;
    if (mode === "sub") onSubstitute(target);
    else if (mode === "swap") onSwap(target);
  }
  return (
    <section aria-label="Selected player actions" style={{ position: "sticky", bottom: 10, zIndex: 8, marginTop: 10, padding: 12, border: "1px solid var(--admin-divider, #3A3E44)", borderRadius: 12, background: "var(--admin-inset, #161719)", boxShadow: "0 4px 18px rgba(0,0,0,.24)", color: "var(--admin-text, #fff)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 10 }}>
        <span style={{ minWidth: 0, flex: 1, fontWeight: 800 }}>{playerLabel(player)} {isCaptain && <CaptainBadge />}</span>
        <button type="button" aria-label="Close player actions" onClick={onCancel} style={{ ...actionStyle, minHeight: 34, padding: "5px 10px" }}>Close</button>
      </div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 7 }}>
        {canCaptain && <button type="button" disabled={disabled || isCaptain} onClick={onCaptain} style={{ ...actionStyle, flex: "1 1 115px", color: "var(--admin-on-warning, #18201A)", background: "var(--admin-warning-solid, #F4CB51)", opacity: disabled || isCaptain ? .55 : 1 }}>{isCaptain ? "Captain" : "Make captain"}</button>}
        <button type="button" disabled={disabled || !substitutes.length} aria-pressed={mode === "sub"} onClick={() => chooseMode("sub")} style={{ ...actionStyle, flex: "1 1 115px", opacity: disabled || !substitutes.length ? .48 : 1 }}>Substitute</button>
        {onSwap && <button type="button" disabled={disabled || !swaps.length} aria-pressed={mode === "swap"} onClick={() => chooseMode("swap")} style={{ ...actionStyle, flex: "1 1 115px", opacity: disabled || !swaps.length ? .48 : 1 }}>Swap positions</button>}
      </div>
      {mode && <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8, marginTop: 10 }}>
        <label style={{ flex: "1 1 175px", fontSize: "var(--type-caption, 12px)", fontWeight: 650 }}>
          {mode === "sub" ? substituteLabel : "Choose another starter"}
          <select className="admin-player-choice" value={target} disabled={disabled} onChange={(event) => setTarget(event.target.value)} style={{ ...actionStyle, width: "100%", marginTop: 4 }}>
            <option value="">Choose player</option>
            {candidates.map((candidate) => <option key={candidate.id} value={candidate.id}>{playerLabel(candidate)}</option>)}
          </select>
        </label>
        <button type="button" disabled={disabled || !validTarget} onClick={confirm} style={{ ...actionStyle, alignSelf: "flex-end", background: "var(--admin-primary-bg, #4FC263)", color: "var(--admin-primary-fg, #07130B)", opacity: disabled || !validTarget ? .5 : 1 }}>{mode === "sub" ? "Select replacement" : "Swap"}</button>
      </div>}
    </section>
  );
}
