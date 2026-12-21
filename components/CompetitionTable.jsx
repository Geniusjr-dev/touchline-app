"use client";

import { useState } from "react";
import StandingsCard, { StandingsControls } from "@/components/StandingsCard";
import { leagueScopedRows } from "@/lib/standings-display.mjs";

export default function CompetitionTable({ t, competition, rows }) {
  const [view, setView] = useState("full");
  const [scope, setScope] = useState("overall");
  if (!rows.length) return <div className="tl-standings-card p-6 text-center" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)", color: "var(--tl-color-dim)" }}>The table will appear when teams are registered for this league.</div>;
  const champion = competition.competitionType === "league";
  return <div className="tl-standings-panel">
    <StandingsControls view={view} onChange={setView} t={t}>
      <select aria-label="Table scope" className="tl-standings-scope" value={scope} onChange={(event) => setScope(event.target.value)} style={{ background: "var(--tl-color-pill)", borderColor: "var(--tl-color-pill-border)", color: "var(--tl-color-text)" }}>
        <option value="overall">Overall</option><option value="home">Home</option><option value="away">Away</option>
      </select>
    </StandingsControls>
    <StandingsCard rows={leagueScopedRows(rows, scope)} view={view} t={t} markerFor={(_, index) => champion && index === 0 ? { kind: "champion", label: "champion position" } : null} />
    {champion && <div className="tl-standings-legend" style={{ color: "var(--tl-color-dim)" }}><span data-qualification="secondary" style={{ background: "var(--tl-color-yellow)" }} />Champion position</div>}
  </div>;
}
