"use client";

import FollowButton from "@/components/FollowButton";
import Image from "next/image";
import Link from "next/link";
import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeft, Trophy } from "lucide-react";
import { BottomNav, Crest } from "@/components/ui";
import { BRACKET, buildKnockoutLayout } from "@/lib/knockout-layout.mjs";
import { competitionHeaderColour } from "@/lib/design-system.mjs";
import { IMEC_ID } from "@/lib/competition-name.mjs";
import { formatMatchDate as dated } from "@/lib/match-date.mjs";
import { editionQualification, fixtureStages, matchWinner, seasonFinal, shootoutLoser } from "@/lib/tournament.mjs";

const tabs = ["Group Tables", "Knockout", "Fixtures", "Seasons"];
const teamName = (teams, id) => teams[id]?.name || "TBD";
const keyFor = (season) => season.id || "legacy";

function TeamMark({ teams, id, t, size = 25 }) {
  return <Crest size={size} logo={teams[id]?.logoUrl} ring={t.divider} />;
}

function Controls({ label, options, selected, onChange, t }) {
  return <div role="group" aria-label={label} className="flex gap-1 overflow-x-auto rounded-full p-1" style={{ background: t.pill }}>
    {options.map((item) => <button key={item} type="button" aria-pressed={selected === item} onClick={() => onChange(item)}
      className="min-h-10 grow whitespace-nowrap rounded-full px-3 text-sm font-bold" style={{ background: selected === item ? t.card : "transparent", color: selected === item ? t.text : t.dim }}>{item}</button>)}
  </div>;
}

function GroupCard({ title, rows, statuses, view, t }) {
  const columns = view === "Short" ? ["PL", "GD", "PTS"] : view === "Form" ? ["PL", "Form", "PTS"] : ["PL", "W", "D", "L", "+/-", "GD", "PTS"];
  const widths = { PL: "7%", W: "6%", D: "6%", L: "6%", "+/-": "10%", GD: "9%", PTS: "9%", Form: "32%" };
  return <section className="mb-4 overflow-hidden rounded-2xl" style={{ background: t.card, border: `1px solid ${t.divider}` }}>
    <table className="w-full table-fixed text-center text-sm tabular-nums" aria-label={title}>
      <colgroup><col />{columns.map((label) => <col key={label} style={{ width: widths[label] }} />)}</colgroup>
      <thead><tr style={{ color: t.dim }}>
        <th scope="col" className="py-4 pl-4 text-left text-sm font-bold" style={{ color: t.text }}>{title}</th>
        {columns.map((label) => <th scope="col" key={label} className="py-4 text-xs font-bold">{label}</th>)}
      </tr></thead>
      <tbody>{rows.map((row, index) => {
        const status = statuses.get(row.id);
        const directPlace = status === "direct" || status === "provisional";
        const color = directPlace ? "#23ad67" : status ? "#f5c518" : "transparent";
        const gd = row.gf - row.ga;
        const values = { PL: row.pl, W: row.w, D: row.d, L: row.l, "+/-": `${row.gf}-${row.ga}`, GD: gd > 0 ? `+${gd}` : gd, PTS: row.pts, Form: row.form?.slice(-5).join(" ") || "\u00B7" };
        return <tr key={row.id}>
          <th scope="row" className="relative text-left font-medium">
            <span aria-hidden="true" className="absolute inset-y-1 left-0 w-1 rounded-full" style={{ background: color }} />
            <Link href={`/team/${row.id}`} className="flex min-h-12 items-center gap-2 py-2 pl-2 pr-1">
              <span className="w-5 shrink-0 text-center font-bold">{index + 1}</span>
              <Crest logo={row.logoUrl} size={22} ring={t.divider} />
              <span className="min-w-0 break-words leading-tight">{row.name}{status && <span className="sr-only">, {status === "direct" || status === "third" ? "qualified" : directPlace ? "in a qualification place" : "possible qualification"}</span>}</span>
            </Link>
          </th>
          {columns.map((label) => <td key={label} className={label === "PTS" ? "font-extrabold" : ""}>{values[label]}</td>)}
        </tr>;
      })}</tbody>
    </table>
  </section>;
}

function Standings({ season, t }) {
  const [view, setView] = useState("Full");
  const groups = season.groupTables || [];
  const result = editionQualification(season);
  if (!groups.length) return <Empty t={t}>No group standings yet.</Empty>;
  return <>
    <div className="mb-4"><Controls label="Table view" options={["Short", "Full", "Form"]} selected={view} onChange={setView} t={t} /></div>
    {groups.map(({ group, rows }) => <GroupCard key={group} title={`Grp. ${String.fromCharCode(64 + group)}`} rows={rows} statuses={result.status} view={view} t={t} />)}
    {result.ranked.length > 0 && <GroupCard title="Best third-placed teams" rows={result.ranked} statuses={result.status} view={view} t={t} />}
    <div translate="no" className="space-y-2 px-1 text-sm" style={{ color: t.dim }}>
      <p><span className="mr-2 inline-block h-3 w-3 rounded-sm bg-[#23ad67]" />Qualification to {result.roundLabel}</p>
      {result.wanted > 0 && <p><span className="mr-2 inline-block h-3 w-3 rounded-sm bg-[#f5c518]" />Possible qualification to {result.roundLabel}</p>}
    </div>
  </>;
}

function MatchLink({ match, teams, t }) {
  const loser = shootoutLoser(match);
  const side = (id) => loser && id === loser ? { color: t.dim, textDecoration: "line-through" } : undefined;
  const showScore = match.abandoned || ["live", "ht", "et_live", "et_ht", "ft", "awarded"].includes(match.status);
  const score = showScore ? `${match.hs} - ${match.as}` : match.time || "TBD";
  const pens = Boolean(match.shootout);
  return <Link href={`/match/${match.id}`} className="grid min-h-16 grid-cols-[minmax(0,1fr)_66px_minmax(0,1fr)] items-center gap-1 px-2 py-2" style={{ color: t.text }}>
      <span className="flex min-w-0 items-center justify-end gap-2 text-right text-sm font-semibold"><span className="min-w-0 break-words" style={side(match.home)}>{teamName(teams, match.home)}</span><TeamMark id={match.home} teams={teams} t={t} /></span>
      <span className="text-center font-bold tabular-nums">{score}{(match.abandoned || pens) && <small className="block whitespace-nowrap text-xs" style={{ color: t.dim }}>{match.abandoned ? "Abandoned" : "PEN"}</small>}</span>
      <span className="flex min-w-0 items-center gap-2 text-sm font-semibold"><TeamMark id={match.away} teams={teams} t={t} /><span className="min-w-0 break-words" style={side(match.away)}>{teamName(teams, match.away)}</span></span>
  </Link>;
}

function FixtureSections({ matches, teams, t }) {
  return <div className="space-y-4">
    {fixtureStages(matches).map(({ title, matches }) => (
      <section key={title} className="overflow-hidden rounded-2xl pb-3" style={{ background: t.card }}>
        <h2 className="mx-4 py-4 text-lg font-extrabold sm:mx-6 sm:text-xl">{title}</h2>
        {matches.map((match, index) => <div key={match.id}>
          {(index === 0 || matches[index - 1].date !== match.date) && (
            <h3 className="px-4 pt-3 text-sm font-semibold sm:px-6" style={{ color: t.dim }}>{dated(match.date)}</h3>
          )}
          <MatchLink match={match} teams={teams} t={t} />
          {match.abandoned && <p className="px-4 pb-2 text-center text-xs" style={{ color: t.dim }}>{match.decisionReason}</p>}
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
  const status = match.abandoned ? "Abandoned" : match.shootout ? "PEN" :
    match.status === "postponed" ? "Postponed" : match.status === "cancelled" ? "Cancelled" : null;
  const metadata = [status, date, kickoff].filter(Boolean).join(" \u00B7 ");
  const description = [label || match.round, `${teamName(teams, match.home)} vs ${teamName(teams, match.away)}`,
    scored ? `${match.hs} - ${match.as}` : null, metadata, match.venueName].filter(Boolean).join(", ");
  return <Link href={`/match/${match.id}`} aria-label={description} title={description}
    className="flex flex-col items-center rounded-md border px-1 py-[3px] text-center leading-tight hover:brightness-95 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2"
    style={{ width: BRACKET.cardWidth, height: BRACKET.cardHeight, background: t.card, borderColor: t.divider, color: t.text }}>
    <div className="grid w-full grid-cols-2 gap-0.5">
      {["home", "away"].map((side) => {
        const id = match[side];
        const name = teamName(teams, id);
        const displayName = teams[id]?.short?.trim() || name;
        return <div key={side} className="flex min-w-0 flex-col items-center gap-px">
          <TeamMark id={id} teams={teams} t={t} size={18} />
          <strong title={name} className={`block w-full truncate text-[10px] leading-[11px] font-semibold ${id && id === loser ? "line-through" : ""}`}
            style={{ color: id && id === loser ? t.dim : t.text }}>{displayName}</strong>
        </div>;
      })}
    </div>
    {scored && <span className="mt-0.5 text-[13px] font-semibold tabular-nums leading-none">{match.hs} - {match.as}</span>}
    <span className="mt-0.5 block w-full truncate text-[9px] leading-[10px] tabular-nums" style={{ color: t.dim }}>{metadata}</span>
    {match.venueName && <span className="block w-full truncate text-[9px] leading-[10px]" title={match.venueName} style={{ color: t.dim }}>{match.venueName}</span>}
    {label && <span className={`mt-auto rounded px-1 py-px text-[9px] font-bold leading-none ${label === "FINAL" ? "bg-[#f5d86e] text-[#392c03]" : "bg-[#69bce8] text-[#12394d]"}`}>{label}</span>}
  </Link>;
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

  if (!hasMatches) return <Empty t={t}>No knockout matches yet.</Empty>;
  return <div ref={viewport} tabIndex={0} aria-label="Knockout bracket, scroll horizontally to see all rounds"
    className="w-full min-w-0 overflow-x-auto rounded-xl" style={{ background: t.card, overscrollBehaviorX: "contain" }}>
    <div style={{ width: "max-content", minWidth: "100%" }}>
      <div className="relative mx-auto" style={{ width, height }}>
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0" width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
          {paths.map(({ from, to, d }) => <path key={`${from}:${to}`} d={d} fill="none" stroke={t.divider} strokeWidth="1.5" strokeLinejoin="round" strokeLinecap="round" />)}
        </svg>
        <div className="absolute flex w-28 -translate-x-1/2 flex-col items-center gap-1 text-center" style={{ left: centerX, bottom: height - centerY + BRACKET.cardHeight / 2 + 12 }}>
          {finalTrophy ? <Image src={finalTrophy} alt="IMEC trophy" width={255} height={320} unoptimized className="h-[52px] w-auto object-contain" />
            : <Trophy aria-hidden="true" strokeWidth={1.4} className="h-[52px] w-[52px]" style={{ color: winner ? "#d7ae49" : t.dim, opacity: winner ? 1 : 0.48 }} />}
          <span className="text-[10px] font-semibold uppercase tracking-wider" style={{ color: t.dim }}>Champion</span>
          {winner && <div className="flex w-full items-center justify-center gap-1"><TeamMark id={winner} teams={teams} t={t} size={19} /><strong className="truncate text-[10px]" title={teamName(teams, winner)}>{teamName(teams, winner)}</strong></div>}
        </div>
        {!hasFinal && <span className="absolute w-28 -translate-x-1/2 -translate-y-1/2 text-center text-[10px]" style={{ left: centerX, top: centerY, color: t.dim }}>Final not scheduled</span>}
        {entries.map(({ match, x, y, label }) => <div key={match.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: x, top: y }}>
          <BracketMatch match={match} teams={teams} t={t} label={label} />
        </div>)}
      </div>
    </div>
  </div>;
}

function Empty({ t, children }) {
  return <p className="rounded-2xl p-6 text-center" style={{ background: t.card, color: t.dim }}>{children}</p>;
}

export default function TournamentCentre({ state, t, initialTab = "Group Tables", initialEdition = null }) {
  const [tab, setTab] = useState(initialTab);
  const [selection, setSelection] = useState(initialEdition);
  const season = state.seasons.find((item) => keyFor(item) === selection) || state.seasons[0];
  const { competition, teams } = state;
  return <div className="touchline-public-shell min-h-screen pb-24" style={{ background: t.bg, color: t.text }}>
    <header className="touchline-public-header" style={{ background: competitionHeaderColour(competition.themeColor), color: "white" }}>
      <div className="touchline-header-inner px-3 pt-2 sm:px-4">
        <div className="flex min-h-12 items-center gap-2">
          <Link href="/leagues" aria-label="Back to competitions" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/30"><ChevronLeft size={22} /></Link>
          <select aria-label="Season" value={keyFor(season)} onChange={(event) => setSelection(event.target.value)} className="ml-auto min-h-10 max-w-[44%] rounded-full border border-white/30 bg-black/20 px-2 text-sm font-semibold">
            {state.seasons.map((item) => <option key={keyFor(item)} value={keyFor(item)} style={{ background: t.card, color: t.text }}>{item.label}</option>)}
          </select>
          <FollowButton type="competition" id={competition.id} name={competition.name} logoUrl={competition.logoUrl}
            className="min-h-10 border border-white/30 text-sm" />
        </div>
        <div className="flex min-h-16 items-center gap-3 py-2">
          <Crest logo={competition.logoUrl} size={40} />
          <div className="min-w-0 flex-1"><h1 className="truncate text-[17px] font-bold leading-tight">{competition.name}</h1><p className="text-sm text-white/90">{competition.country}</p></div>
        </div>
      </div>
      <nav aria-label="Tournament sections" className="touchline-competition-tabs border-t border-white/20 px-2">
        {tabs.map((item) => <button type="button" key={item} aria-pressed={tab === item} onClick={() => setTab(item)} className="border-b-[3px] px-3 py-2 leading-tight" style={{ borderColor: tab === item ? "#FFFFFF" : "transparent", opacity: tab === item ? 1 : 0.94 }}>{item}</button>)}
      </nav>
    </header>
    <main className={`mx-auto px-3 py-4 ${tab === "Knockout" ? "max-w-[100rem]" : "max-w-4xl"}`}>
      {tab === "Group Tables" && <Standings season={season} t={t} />}
      {tab === "Knockout" && <TournamentKnockout season={season} competition={competition} teams={teams} t={t} />}
      {tab === "Fixtures" && (season.matches.length
        ? <FixtureSections matches={season.matches} teams={teams} t={t} />
        : <Empty t={t}>No fixtures in this edition.</Empty>)}
      {tab === "Seasons" && state.seasons.map((item) => {
        const decidingMatch = seasonFinal(item.matches);
        const champion = decidingMatch && matchWinner(decidingMatch);
        const runnerUp = decidingMatch && (champion === decidingMatch.home ? decidingMatch.away : decidingMatch.home);
        return <article key={keyFor(item)} className="mb-3 rounded-2xl p-4" style={{ background: t.card, border: `1px solid ${t.divider}` }}>
          <button type="button" className="flex w-full items-center justify-between gap-2 text-left font-extrabold" onClick={() => { setSelection(keyFor(item)); setTab(champion ? "Knockout" : "Group Tables"); }}>
            <span>{item.label}</span>
          </button>
          {champion ? <>
            <div className="mt-4 flex flex-wrap gap-5">{[[champion, "Winner"], [runnerUp, "Runner-up"]].map(([id, label]) =>
              <Link key={label} href={`/team/${id}`} className="flex items-center gap-2"><TeamMark id={id} teams={teams} t={t} size={30} /><span><small className="block" style={{ color: t.dim }}>{label}</small><strong>{teamName(teams, id)}</strong></span></Link>)}</div>
          </> : <p className="mt-3 text-sm" style={{ color: t.dim }}>No confirmed champion yet.</p>}
        </article>;
      })}
    </main>
    <BottomNav t={t} active="Leagues" />
  </div>;
}

export function TournamentKnockout({ season, competition, teams, t }) {
  return <Knockout key={season.id || "legacy"}
    matches={season.matches}
    teams={teams} t={t}
    finalTrophy={competition.id === IMEC_ID ? "/imec-final-trophy.webp" : null} />;
}
