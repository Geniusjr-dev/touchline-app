"use client";

import { shootoutKickRecords } from "@/lib/live-shootout.mjs";
import { matchFactsShootoutKicks } from "@/lib/match-facts.mjs";
import { shootoutSummary } from "@/lib/shootout-phase.mjs";
import { Check, X } from "lucide-react";

function KickMark({ kick, team }) {
  return <span role="img" aria-label={`${team}, kick ${kick.number}: ${kick.scored ? "scored" : "missed"}`}
    title={`Kick ${kick.number}: ${kick.scored ? "scored" : "missed"}`} className="inline-flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-white"
    style={{ background: kick.scored ? "var(--tl-kick-scored)" : "var(--tl-kick-missed)" }}>
    {kick.scored ? <Check size={15} strokeWidth={2.7} aria-hidden="true" /> : <X size={14} strokeWidth={2.7} aria-hidden="true" />}
  </span>;
}

export default function ShootoutFacts({ match, home, away, t }) {
  const summary = shootoutSummary(match);
  if (!summary) return null;
  const kicks = shootoutKickRecords(match.liveShootout);
  const hasNames = kicks.some(kick => kick.name);
  const name = { home: home.name, away: away.name };
  const sideRows = [["home", home], ["away", away]];
  return <section aria-label="Penalty shootout" className="mx-2 my-2 rounded-xl px-3 py-3" style={{ background: "var(--tl-color-card)", border: `1px solid var(--tl-color-divider)`, color: "var(--tl-color-text)" }}>
    <div className="flex items-center justify-between gap-2">
      <h2 className="font-bold" style={{ fontSize: "var(--type-subheading)" }}>Penalty shootout</h2>
      <span aria-live="polite" className="font-bold tabular-nums" style={{ color: summary.phase === "live" ? "var(--tl-live-text)" : "var(--tl-color-dim)", fontSize: "var(--type-body)" }}>
        {summary.phase === "pending" ? "Awaiting start" : summary.phase === "live" ? "Live" : "Complete"}
      </span>
    </div>
    <div className="mt-3 grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2 text-sm font-semibold">
      <span className="text-right break-words">{home.displayName || home.name}</span>
      <span className="rounded-md px-2 py-1 tabular-nums" style={{ background: "var(--tl-color-pill)", fontSize: 17 }}>{summary.home === null ? "TBD" : `${summary.home} - ${summary.away}`}</span>
      <span className="break-words">{away.displayName || away.name}</span>
    </div>
    {kicks.length === 0 ? <p className="mt-3 text-sm" style={{ color: "var(--tl-color-dim)" }}>{summary.phase === "complete" ? "Individual kicks not recorded." : summary.phase === "pending" ? "Straight to penalties." : "First kick pending."}</p>
      : !hasNames ? <div className="mt-4 space-y-3">
        {sideRows.map(([side, team]) => <div key={side} className="grid grid-cols-[minmax(80px,32%)_minmax(0,1fr)] items-start gap-2">
          <span className="text-sm font-semibold break-words">{team.displayName || team.name}</span>
          <div className="flex flex-wrap gap-1.5">{kicks.filter(k => k.side === side).map(kick => <KickMark key={kick.number} kick={kick} team={name[side]} />)}</div>
        </div>)}
      </div> : <ol className="mt-3 space-y-2" aria-label={summary.phase === "live" ? "Latest kicks first" : "Kicks in order"}>
        {matchFactsShootoutKicks(match, kicks).map(kick => <li key={`${kick.side}-${kick.number}`} className="grid grid-cols-2 items-center gap-2">
          <div className={kick.side === "home" ? "flex items-center gap-2 min-w-0" : "col-start-2 flex flex-row-reverse items-center gap-2 text-right min-w-0"}>
            <KickMark kick={kick} team={name[kick.side]} />
            {kick.name && <div className="min-w-0"><div className="break-words text-sm font-semibold">{kick.name}</div><div className="text-xs tabular-nums" style={{ color: "var(--tl-color-dim)" }}>{kick.home} - {kick.away}</div></div>}
          </div>
        </li>)}
      </ol>}
  </section>;
}
