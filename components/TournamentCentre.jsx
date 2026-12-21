"use client";

import { shootoutPhase } from "@/lib/shootout-phase.mjs";
import CompetitionFixtureRow from "@/components/CompetitionFixtureRow";
import { PlayerStatistics, TeamStatistics } from "@/components/CompetitionStatistics";
import { competitionHeaderColour } from "@/lib/design-system.mjs";
import CompetitionHeader from "@/components/CompetitionHeader";
import StandingsCard, { StandingsControls } from "@/components/StandingsCard";
import { qualificationMarker, qualificationDisplayLabel } from "@/lib/standings-display.mjs";
import Image from "next/image";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Trophy } from "lucide-react";
import { BottomNav, Crest } from "@/components/ui";
import { BRACKET, buildKnockoutLayout } from "@/lib/knockout-layout.mjs";
import { IMEC_ID } from "@/lib/competition-name.mjs";
import { liveKnockout } from "@/lib/live-knockout.mjs";
import { formatMatchDate as dated } from "@/lib/match-date.mjs";
import { editionQualification, fixtureStages, matchWinner, seasonFinal, shootoutLoser } from "@/lib/tournament.mjs";

const tabs = ["Group Tables", "Knockout", "Fixtures", "Player stats", "Team stats", "Seasons"];
const teamName = (teams, id) => teams[id]?.name || "TBD";
const keyFor = (season) => season.id || "legacy";

function TeamMark({ teams, id, t, size = 25 }) {
  return <Crest size={size} logo={teams[id]?.logoUrl} label={teams[id]?.name} ring={t.divider} />;
}

function Standings({ season, t }) {
  const [view, setView] = useState("full");
  const groups = season.groupTables || [];
  const result = editionQualification(season);
  if (!groups.length) return <Empty t={t}>No group table yet.</Empty>;
  const markerFor = (row) => qualificationMarker(result.status.get(row.id));
  return <div className="tl-standings-panel">
    <StandingsControls view={view} onChange={setView} t={t} />
    {groups.map(({ group, rows }) => <StandingsCard key={group} title={`Group ${String.fromCharCode(64 + group)}`} rows={rows} markerFor={markerFor} view={view} t={t} />)}
    {result.ranked.length > 0 && <StandingsCard title={result.wildcardRank && result.wildcardRank !== 3 ? `Best teams in position ${result.wildcardRank}` : "Best third-placed teams"} rows={result.ranked} markerFor={markerFor} view={view} t={t} />}
    <div translate="no" className="tl-standings-legend" style={{ color: "var(--tl-color-dim)" }}><span style={{ background: "var(--tl-color-green)" }} />Qualification to {qualificationDisplayLabel(result.roundLabel)}</div>
    {result.wanted > 0 && <div translate="no" className="tl-standings-legend" style={{ color: "var(--tl-color-dim)" }}><span data-qualification="secondary" style={{ background: "var(--tl-color-yellow)" }} />Possible qualification to {qualificationDisplayLabel(result.roundLabel)}</div>}
  </div>;
}

function FixtureSections({ matches, teams, t, now }) {
  return <div className="space-y-3">
    {fixtureStages(matches).map(({ title, matches }) => (
      <section key={title} className="overflow-hidden rounded-xl pb-1" style={{ background: "var(--tl-color-card)", border: `1px solid var(--tl-color-divider)` }}>
        <h2 className="px-3 py-3 text-sm font-bold">{title}</h2>
        {matches.map((match, index) => <div key={match.id}>
          {(index === 0 || matches[index - 1].date !== match.date) && (
            <h3 className="px-3 py-2 text-xs font-semibold" style={{ color: "var(--tl-color-dim)" }}>{dated(match.date)}</h3>
          )}
          <CompetitionFixtureRow match={match} teams={teams} t={t} now={now} first={index === 0 || matches[index - 1].date !== match.date} />
          {match.abandoned && <p className="px-4 pb-2 text-center text-xs" style={{ color: "var(--tl-color-dim)" }}>{match.decisionReason}</p>}
        </div>)}
      </section>
    ))}
  </div>;
}

function BracketMatch({ match, teams, t, label }) {
  const loser = shootoutLoser(match);
  const scored = match.abandoned || ["live", "ht", "et_live", "et_ht", "ft", "awarded"].includes(match.status);
  const date = dated(match.date, { fallback: "TBD" });
  const kickoff = !scored && match.time ? String(match.time).slice(0, 5) : null;
  const phase = shootoutPhase(match);
  const status = match.abandoned ? "Abandoned" : phase === "live" ? "PEN live" : phase === "pending" ? "PEN pending" : phase === "complete" ? "PEN" :
    match.status === "postponed" ? "Postponed" : match.status === "cancelled" ? "Cancelled" : null;
  const metadata = [status, date, kickoff].filter(Boolean).join(" \u00B7 ");
  const description = [label || match.round, `${teamName(teams, match.home)} vs ${teamName(teams, match.away)}`,
    scored ? `${match.hs} - ${match.as}` : null, metadata, match.venueName].filter(Boolean).join(", ");
  const Card = match.projection ? "div" : Link;
  return <Card {...(match.projection ? {} : { href: `/match/${match.id}` })} aria-label={match.projection ? `Projected: ${description}` : description} title={description}
    className="flex flex-col items-center rounded-md border px-1 py-[3px] text-center leading-tight hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
    style={{ width: BRACKET.cardWidth, height: BRACKET.cardHeight, background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)", borderStyle: match.projection ? "dashed" : "solid", color: "var(--tl-color-text)" }}>
    <div className="grid w-full grid-cols-2 gap-0.5">
      {["home", "away"].map((side) => {
        const id = match[side];
        const name = id ? teamName(teams, id) : match[side + "Seed"] || "TBD";
        const displayName = teams[id]?.short?.trim() || name;
        return <div key={side} className="flex min-w-0 flex-col items-center gap-px">
          <TeamMark id={id} teams={teams} t={t} size={18} />
          <strong title={name} className={`block w-full truncate text-[10px] leading-[11px] font-semibold ${id && id === loser ? "line-through" : ""}`}
            style={{ color: id && id === loser ? "var(--tl-color-dim)" : "var(--tl-color-text)" }}>{displayName}</strong>
        </div>;
      })}
    </div>
    {scored && <span className="mt-0.5 text-[13px] font-semibold tabular-nums leading-none">{match.hs} - {match.as}</span>}
    <span className="mt-0.5 block w-full truncate text-[9px] leading-[10px] tabular-nums" style={{ color: "var(--tl-color-dim)" }}>{metadata}</span>
    {match.venueName && <span className="block w-full truncate text-[9px] leading-[10px]" title={match.venueName} style={{ color: "var(--tl-color-dim)" }}>{match.venueName}</span>}
    {label && <span className={`mt-auto rounded px-1 py-px text-[9px] font-bold leading-none ${label === "FINAL" ? "bg-[#f5d86e] text-[#392c03]" : "bg-[#69bce8] text-[#12394d]"}`}>{label}</span>}
  </Card>;
}

function Knockout({ matches, teams, t, finalTrophy }) {
  const viewport = useRef(null);
  const layout = useMemo(() => buildKnockoutLayout(matches), [matches]);
  const { width, height, centerX, centerY, entries, paths, hasFinal, winner } = layout;
  const hasMatches = entries.length > 0;
  // Centre the final before paint on first open or when the round count changes.
  // Live updates keep the user's current scroll position.
  useLayoutEffect(() => {
    const element = viewport.current;
    if (element) element.scrollLeft = Math.max(0, (element.scrollWidth - element.clientWidth) / 2);
  }, [width, hasMatches]);

  if (!hasMatches) return <Empty t={t}>No knockout fixtures.</Empty>;
  return <div ref={viewport} tabIndex={0} aria-label="Knockout bracket, scroll horizontally to see all rounds"
    className="w-full min-w-0 overflow-x-auto rounded-xl" style={{ background: "var(--tl-color-card)", overscrollBehaviorX: "contain" }}>
    <div style={{ width: "max-content", minWidth: "100%" }}>
      <div className="relative mx-auto" style={{ width, height }}>
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {paths.map(({ from, to, d }) => <path key={`${from}:${to}`} d={d} fill="none" stroke={t.divider} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />)}
        </svg>
        <div className="absolute flex w-28 -translate-x-1/2 flex-col items-center gap-1 text-center" style={{ left: centerX, bottom: height - centerY + BRACKET.cardHeight / 2 + 12 }}>
          {finalTrophy ? <Image src={finalTrophy} alt="IMEC trophy" width={255} height={320} unoptimized className="h-[52px] w-auto object-contain" />
            : <Trophy aria-hidden="true" strokeWidth={1.4} className="h-[52px] w-[52px]" style={{ color: winner ? "#d7ae49" : "var(--tl-color-dim)", opacity: winner ? 1 : 0.48 }} />}
          <span className="text-[12px] font-semibold" style={{ color: "var(--tl-color-dim)" }}>Champion</span>
          {winner && <div className="flex w-full items-center justify-center gap-1"><TeamMark id={winner} teams={teams} t={t} size={19} /><strong className="truncate text-[10px]" title={teamName(teams, winner)}>{teamName(teams, winner)}</strong></div>}
        </div>
        {!hasFinal && <span className="absolute w-28 -translate-x-1/2 -translate-y-1/2 text-center text-[10px]" style={{ left: centerX, top: centerY, color: "var(--tl-color-dim)" }}>Final not scheduled</span>}
        {entries.map(({ match, x, y, label }) => <div key={match.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y }}>
          <BracketMatch match={match} teams={teams} t={t} label={label} />
        </div>)}
      </div>
    </div>
  </div>;
}

function Empty({ t, children }) {
  return <p className="rounded-lg p-6 text-center" style={{ background: "var(--tl-color-card)", color: "var(--tl-color-dim)" }}>{children}</p>;
}

export default function TournamentCentre({ state, t, initialTab = "Group Tables", initialEdition = null, now = 0 }) {
  const [tab, setTab] = useState(initialTab);
  const [selection, setSelection] = useState(initialEdition);
  const season = state.seasons.find((item) => keyFor(item) === selection) || state.seasons[0];
  const { competition, teams } = state;
  const statsProps = { t, competition, seasons: state.seasons.map(item => ({ ...item, id: keyFor(item) })), seasonId: keyFor(season), themeColor: competitionHeaderColour(competition.themeColor), onSeasonChange: setSelection };
  return <div className="touchline-public-shell min-h-screen pb-24" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
    <CompetitionHeader competition={competition} seasons={state.seasons} seasonKey={keyFor} seasonValue={keyFor(season)} onSeasonChange={setSelection}
      followId={competition.id} tabs={tabs} tab={tab} onTabChange={setTab} t={t} />
    <main className={`mx-auto px-2 py-2 ${tab === "Knockout" ? "max-w-[100rem]" : "max-w-4xl"}`}>
      {tab === "Group Tables" && <Standings season={season} t={t} />}
      {tab === "Knockout" && <TournamentKnockout season={season} competition={competition} teams={teams} t={t} />}
      {tab === "Fixtures" && (season.matches.length
        ? <FixtureSections matches={season.matches} teams={teams} t={t} now={now} />
        : <Empty t={t}>No fixtures in this edition.</Empty>)}
      {tab === "Player stats" && <PlayerStatistics key={`player:${keyFor(season)}`} records={season.playerStats || []} {...statsProps} />}
      {tab === "Team stats" && <TeamStatistics key={`team:${keyFor(season)}`} records={season.teamStats || []} {...statsProps} />}
      {tab === "Seasons" && state.seasons.map((item) => {
        const decidingMatch = seasonFinal(item.matches);
        const champion = decidingMatch && matchWinner(decidingMatch);
        const runnerUp = decidingMatch && (champion === decidingMatch.home ? decidingMatch.away : decidingMatch.home);
        return <article key={keyFor(item)} className="mb-3 rounded-lg p-4" style={{ background: "var(--tl-color-card)", border: `1px solid var(--tl-color-divider)` }}>
          <button type="button" className="flex w-full items-center justify-between gap-2 text-left font-extrabold" onClick={() => { setSelection(keyFor(item)); setTab(champion ? "Knockout" : "Group Tables"); }}>
            <span>{item.label}</span>
          </button>
          {champion ? <>
            <div className="mt-4 flex flex-wrap gap-5">{[[champion, "Winner"], [runnerUp, "Runner-up"]].map(([id, label]) =>
              <Link key={label} href={`/team/${id}`} className="flex items-center gap-2"><TeamMark id={id} teams={teams} t={t} size={30} /><span><small className="block" style={{ color: "var(--tl-color-dim)" }}>{label}</small><strong>{teamName(teams, id)}</strong></span></Link>)}</div>
          </> : <p className="mt-3 text-sm" style={{ color: "var(--tl-color-dim)" }}>Champion not confirmed.</p>}
        </article>;
      })}
    </main>
    <BottomNav t={t} active="Leagues" />
  </div>;
}

export function TournamentKnockout({ season, competition, teams, t }) {
  const projection = liveKnockout(season, competition);
  return <>
    {projection.projected && <p className="mb-2 px-2 text-xs" style={{ color: "var(--tl-color-dim)" }}>Live projection: dashed fixtures are provisional until officially assigned.</p>}
    <Knockout key={season.id || "legacy"}
      matches={projection.matches}
      teams={teams} t={t}
      finalTrophy={competition.id === IMEC_ID ? "/imec-final-trophy.webp" : null} />
  </>;
}
