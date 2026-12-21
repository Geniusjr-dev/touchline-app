"use client";
import { contrastInk } from "@/lib/design-system.mjs";

import Link from "next/link";
import { Crest } from "@/components/ui";
import { standingsColumns, standingsValues } from "@/lib/standings-display.mjs";

const widths = { MP: "7%", W: "6%", D: "6%", L: "6%", "GF:GA": "12%", GD: "9%", PTS: "9%", Form: "36%" };
export function StandingsControls({ view, onChange, t, children }) {
  return <div className="tl-standings-controls">
    <div role="group" aria-label="Table view" className="tl-standings-segment" style={{ background: "var(--tl-color-pill)" }}>
      {["short", "full", "form"].map((option) => <button key={option} type="button" aria-pressed={view === option} onClick={() => onChange(option)} style={{ background: view === option ? "var(--tl-color-card)" : "transparent", color: view === option ? "var(--tl-color-text)" : "var(--tl-color-dim)" }}>{option}</button>)}
    </div>
    {children}
  </div>;
}

export default function StandingsCard({ title = "Team", rows, view, markerFor, t, highlightIds = [], liveHighlight = false }) {
  const columns = standingsColumns(view);
  return <section className="tl-standings-card" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)", "--tl-table-divider": "var(--tl-color-divider)" }}>
    <table aria-label={title === "Team" ? "League standings" : title} className="tl-standings-table">
      <colgroup><col />{columns.map((col) => <col key={col} style={{ width: widths[col] }} />)}</colgroup>
      <thead><tr style={{ color: "var(--tl-color-dim)" }}><th scope="col" className="tl-standings-title" style={{ color: "var(--tl-color-text)" }}>{title}</th>{columns.map((col) => <th key={col} scope="col" title={col === "GF:GA" ? "Goals for and against" : undefined}>{col}</th>)}</tr></thead>
      <tbody>{rows.map((row, index) => {
        const marker = markerFor?.(row, index);
        const values = standingsValues(row);
        const highlighted = highlightIds.includes(row.id);
        return <tr key={row.id} style={highlighted ? { background: `color-mix(in srgb, var(--tl-color-green) 6%, var(--tl-color-card))` } : undefined}>
          <th scope="row" className="tl-standings-team-cell">
            {marker && <span className="tl-standings-marker" data-qualification={marker.kind === "direct" ? "direct" : "secondary"} aria-hidden="true" style={{ background: marker.kind === "direct" ? "var(--tl-color-green)" : "var(--tl-color-yellow)" }} />}
            <Link href={`/team/${row.id}`} title={row.name} className="tl-standings-team">
              <span className="tl-standings-rank" style={{ color: "var(--tl-color-dim)" }}>{index + 1}</span>
              <Crest logo={row.logoUrl} label={row.name} size={22} ring={t.divider} />
              <span className="tl-standings-name" style={{ color: "var(--tl-color-text)" }}>{row.name}</span>
              {highlighted && liveHighlight && <span className="tl-table-live-dot tl-live-dot" title="Playing now" aria-label="Playing now" />}
              {marker && <span className="sr-only">, {marker.label}</span>}
            </Link>
          </th>
          {columns.map((col) => <td key={col} className={col === "PTS" ? "tl-standings-points" : undefined} style={{ color: col === "PTS" ? "var(--tl-color-text)" : "var(--tl-color-dim)" }}>
            {col === "Form" ? <span className="tl-standings-form">{values.Form.length ? values.Form.map((result, n) => <span key={n} title={result === "W" ? "Win" : result === "D" ? "Draw" : "Loss"} style={{ background: result === "W" ? "var(--tl-color-win)" : result === "D" ? "var(--tl-color-draw-pill)" : "var(--tl-color-loss)", color: contrastInk(result === "W" ? t.win : result === "D" ? t.drawPill : t.loss) }}>{result}</span>) : <span className="tl-no-form" style={{ color: "var(--tl-color-dim)" }}>No results</span>}</span> : values[col]}
          </td>)}
        </tr>;
      })}</tbody>
    </table>
  </section>;
}
