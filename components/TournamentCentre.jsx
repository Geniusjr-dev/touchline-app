"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { BottomNav, Crest, StatusChip } from "@/components/ui";
import { IMEC_ID } from "@/lib/competition-name.mjs";
import { formatMatchDate as dated } from "@/lib/match-date.mjs";
import { knockoutRound, matchWinner, qualification, seasonFinal, shootoutLoser } from "@/lib/tournament.mjs";

const tabs = ["Group Tables", "Knockout", "Fixtures", "Seasons"];
const finished = (match) => ["ft", "awarded", "cancelled"].includes(match.status);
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
        const color = status === "direct" ? "#23ad67" : status ? "#f5c518" : "transparent";
        const gd = row.gf - row.ga;
        const values = { PL: row.pl, W: row.w, D: row.d, L: row.l, "+/-": `${row.gf}-${row.ga}`, GD: gd > 0 ? `+${gd}` : gd, PTS: row.pts, Form: row.form?.slice(-5).join(" ") || "·" };
        return <tr key={row.id}>
          <th scope="row" className="relative text-left font-medium">
            <span aria-hidden="true" className="absolute inset-y-1 left-0 w-1 rounded-full" style={{ background: color }} />
            <Link href={`/team/${row.id}`} className="flex min-h-12 items-center gap-2 py-2 pl-2 pr-1">
              <span className="w-5 shrink-0 text-center font-bold">{index + 1}</span>
              <Crest logo={row.logoUrl} size={22} ring={t.divider} />
              <span className="min-w-0 break-words leading-tight">{row.name}{status && <span className="sr-only">, {status === "direct" || status === "third" ? "qualified" : "possible qualification"}</span>}</span>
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
  const groupMatches = season.matches.filter((match) => match.groupNumber && !knockoutRound(match.round));
  const complete = season.completed || (groupMatches.length > 0 && groupMatches.every(finished) &&
    groups.every(({ rows }) => rows.length > 1 && rows.every((row) => row.pl >= rows.length - 1)));
  const result = qualification(groups, season.knockout_slots, complete);
  if (!groups.length) return <Empty t={t}>No group standings yet.</Empty>;
  return <>
    <div className="mb-4"><Controls label="Table view" options={["Short", "Full", "Form"]} selected={view} onChange={setView} t={t} /></div>
    {groups.map(({ group, rows }) => <GroupCard key={group} title={`Grp. ${String.fromCharCode(64 + group)}`} rows={rows} statuses={result.status} view={view} t={t} />)}
    {result.ranked.length > 0 && <GroupCard title="Best third-placed teams" rows={result.ranked} statuses={result.status} view={view} t={t} />}
    <div className="space-y-2 px-1 text-sm" style={{ color: t.dim }}>
      <p><span className="mr-2 inline-block h-3 w-3 rounded-sm bg-[#23ad67]" />Qualification to the next stage</p>
      <p><span className="mr-2 inline-block h-3 w-3 rounded-sm bg-[#f5c518]" />Third-place or provisional qualification</p>
      {result.wanted > 0 && <p>{result.wanted} third-placed {result.wanted === 1 ? "team advances" : "teams advance"}; ranked by points, goal difference, then goals scored.</p>}
    </div>
  </>;
}

function MatchLink({ match, teams, t, final = false, finalTrophy = null }) {
  const loser = shootoutLoser(match);
  const side = (id) => loser && id === loser ? { color: final ? "#cbd5e1" : t.dim, textDecoration: "line-through" } : undefined;
  const showScore = match.abandoned || ["live", "ht", "et_live", "et_ht", "ft", "awarded"].includes(match.status);
  const pens = Boolean(match.shootout);
  if (final) return <Link href={`/match/${match.id}`} className="block rounded-xl bg-gradient-to-br from-[#172f57] to-[#713c5a] px-2 py-3 text-white sm:px-4">
    <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-start gap-1 text-center sm:gap-3">
      {["home", "away"].map((key) => <div key={key} className={`flex min-w-0 flex-col items-center gap-1 ${key === "home" ? "col-start-1" : "col-start-3"} row-start-1`}>
        <TeamMark id={match[key]} teams={teams} t={t} size={28} />
        <span className="w-full truncate text-xs font-bold" style={side(match[key])} title={teamName(teams, match[key])}>{teamName(teams, match[key])}</span>
        <strong className="text-sm tabular-nums">{showScore ? match[key === "home" ? "hs" : "as"] : "·"}</strong>
      </div>)}
      {finalTrophy ? (
        <Image src={finalTrophy} alt="IMEC trophy" width={255} height={320} unoptimized
          className="col-start-2 row-start-1 h-[68px] w-[54px] self-center object-contain drop-shadow-md sm:h-[84px] sm:w-[67px]" />
      ) : (
        <Trophy aria-hidden="true" className="col-start-2 row-start-1 mt-2 h-5 w-5 text-[#f5d889] sm:h-8 sm:w-8" />
      )}
    </div>
    <p className="mt-2 text-center text-xs text-white/85">{[match.abandoned ? "Abandoned" : pens ? "PEN" : null, dated(match.date), match.venueName].filter(Boolean).join(" · ")}</p>
  </Link>;
  return <Link href={`/match/${match.id}`} className="block rounded-xl px-3 py-2"
    style={{ background: t.card, color: t.text }}>
      {[["home", "hs"], ["away", "as"]].map(([key, metric]) => <div key={key} className="flex min-h-7 items-center gap-2 text-sm">
        <TeamMark id={match[key]} teams={teams} t={t} size={20} />
        <span className="min-w-0 flex-1 truncate" style={side(match[key])}>{teamName(teams, match[key])}</span>
        <strong className="shrink-0 tabular-nums">{showScore ? match[metric] : "·"}</strong>
      </div>)}
      <p className="text-xs" style={{ color: t.dim }}>{[match.abandoned ? "Abandoned" : pens ? "PEN" : null, dated(match.date)].filter(Boolean).join(" · ")}</p>
      {match.venueName && <p className="truncate text-xs" title={match.venueName} style={{ color: t.dim }}>{match.venueName}</p>}
  </Link>;
}

const fixtureDay = new Intl.DateTimeFormat("en-GB", {
  weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "UTC",
});

function FixtureRow({ match, teams, t }) {
  const loser = shootoutLoser(match);
  const side = (id) => loser && id === loser ? { color: t.dim, textDecoration: "line-through" } : undefined;
  const showScore = match.abandoned || ["live", "ht", "ft", "awarded", "et_live", "et_ht"].includes(match.status);
  const badge = loser ? "PEN" : match.abandoned ? "ABD" : match.status === "cancelled" ? "CANC" : null;
  return <Link href={`/match/${match.id}`}
    className="grid min-h-14 grid-cols-[36px_minmax(0,1fr)_48px_minmax(0,1fr)_36px] items-center gap-1 rounded-lg border-b px-1 text-sm hover:bg-black/5 focus-visible:outline focus-visible:outline-2 dark:hover:bg-white/5 sm:gap-2 sm:px-3"
    style={{ borderColor: t.divider }}>
    <span className="justify-self-start">
      {badge ? <span className="rounded-full px-1.5 py-0.5 text-xs font-semibold" style={{ background: t.chip, color: t.dim }}>{badge}</span>
        : <StatusChip m={match} t={t} />}
    </span>
    <span className="flex min-w-0 items-center justify-end gap-1.5">
      <span className="truncate" style={side(match.home)}>{teamName(teams, match.home)}</span>
      <TeamMark id={match.home} teams={teams} t={t} size={22} />
    </span>
    <strong className="text-center tabular-nums">{showScore ? `${match.hs} - ${match.as}` : match.time || "TBD"}</strong>
    <span className="flex min-w-0 items-center gap-1.5">
      <TeamMark id={match.away} teams={teams} t={t} size={22} />
      <span className="truncate" style={side(match.away)}>{teamName(teams, match.away)}</span>
    </span>
  </Link>;
}

function FixtureSections({ matches, teams, t }) {
  const [page, setPage] = useState(0);
  const byDate = new Map();
  const sorted = [...matches].sort((a, b) =>
    (a.date || "9999").localeCompare(b.date || "9999") ||
    (a.time || "99").localeCompare(b.time || "99"));
  for (const match of sorted) {
    const day = match.date || "";
    if (!byDate.has(day)) byDate.set(day, []);
    byDate.get(day).push(match);
  }

  const dates = [...byDate.keys()];
  const lastPage = Math.ceil(dates.length / 2) - 1;
  const currentPage = Math.min(page, lastPage);
  const visible = dates.slice(currentPage * 2, currentPage * 2 + 2);
  const range = visible.map((day) => dated(day)).join(" - ");
  const control = "grid h-9 w-9 place-items-center rounded-full disabled:opacity-30";

  return <div className="overflow-hidden rounded-xl px-2 pb-2" style={{ background: t.card }}>
    <nav aria-label="Fixture dates" className="grid grid-cols-[1fr_auto_1fr] items-center px-1 py-2">
      <button type="button" aria-label="Earlier fixtures" disabled={currentPage === 0}
        onClick={() => setPage(currentPage - 1)} className={control} style={{ background: t.chip }}>
        <ChevronLeft size={17} />
      </button>
      <strong aria-live="polite" className="px-1 text-center text-sm">{range}</strong>
      <button type="button" aria-label="Later fixtures" disabled={currentPage >= lastPage}
        onClick={() => setPage(currentPage + 1)} className={`${control} justify-self-end`} style={{ background: t.chip }}>
        <ChevronRight size={17} />
      </button>
    </nav>
    {visible.map((day) => <section key={day} className="mt-2">
      <h2 className="rounded-lg px-3 py-2 text-sm font-semibold" style={{ color: t.text, background: t.groupHead }}>
        {day ? fixtureDay.format(new Date(`${day}T12:00:00Z`)) : "Date to be confirmed"}
      </h2>
      {byDate.get(day).map((match) => <FixtureRow key={match.id} match={match} teams={teams} t={t} />)}
    </section>)}
  </div>;
}

function Knockout({ matches, teams, t, finalTrophy }) {
  const [stage, setStage] = useState(null);
  const rounds = new Map();
  matches.forEach((match) => {
    const round = knockoutRound(match.round);
    if (!round) return;
    if (!rounds.has(round.name)) rounds.set(round.name, { ...round, matches: [] });
    rounds.get(round.name).matches.push(match);
  });
  const ordered = [...rounds.values()].sort((a, b) => a.order - b.order);
  if (!ordered.length) return <Empty t={t}>No knockout matches yet.</Empty>;
  const start = Math.max(0, ordered.findIndex((round) => round.name === stage));
  const currentRound = ordered[start];
  const nextRound = currentRound.name === "Third place" ? null : ordered.slice(start + 1).find((round) => round.name !== "Third place");
  const columns = nextRound ? [currentRound, nextRound] : [currentRound];
  const step = 152;
  const left = currentRound.matches.map((match, index) => ({ match, y: index * step }));
  const right = [];
  nextRound?.matches.forEach((match, index) => {
    const feeds = left.filter(({ match: source }) => {
      const winner = matchWinner(source);
      return winner && (match.home === winner || match.away === winner);
    });
    const ideal = feeds.length ? feeds.reduce((sum, entry) => sum + entry.y, 0) / feeds.length : index * step;
    right.push({ match, y: Math.max(ideal, right.length ? right.at(-1).y + step : 0) });
  });
  const height = Math.max(step, ...[...left, ...right].map(({ y }) => y + step));
  return <>
    <Controls label="Knockout rounds" options={ordered.map(({ name }) => name)} selected={currentRound.name} onChange={setStage} t={t} />
    <div className={`mt-4 grid gap-2 sm:gap-4 ${nextRound ? "grid-cols-2" : "grid-cols-1"}`}>
      {columns.map((round, index) => (
        <section key={round.name} className="min-w-0">
          <h2 className="mb-2 px-1 text-sm font-bold sm:text-base">{round.name}</h2>
          <div className="relative" style={{ height }}>
            {(index === 0 ? left : right).map(({ match, y }) => (
              <div key={match.id} className="absolute inset-x-0" style={{ top: y }}>
                <MatchLink match={match} teams={teams} t={t} final={round.name === "Final"} finalTrophy={finalTrophy} />
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  </>;
}

function Empty({ t, children }) {
  return <p className="rounded-2xl p-6 text-center" style={{ background: t.card, color: t.dim }}>{children}</p>;
}

export default function TournamentCentre({ state, t, initialTab = "Group Tables", initialEdition = null }) {
  const [tab, setTab] = useState(initialTab);
  const [selection, setSelection] = useState(initialEdition);
  const season = state.seasons.find((item) => keyFor(item) === selection) || state.seasons[0];
  const { competition, teams } = state;
  return <div className="min-h-screen pb-24" style={{ background: t.bg, color: t.text }}>
    <header className="touchline-public-header" style={{ background: `linear-gradient(135deg,#14294b,${/^#[0-9a-f]{6}$/i.test(competition.themeColor || "") ? competition.themeColor : "#382953"})`, color: "white" }}>
      <div className="touchline-header-inner px-3 pt-5 sm:px-4 sm:pt-6">
        <div className="flex min-h-20 items-center gap-3 py-3 sm:min-h-28">
          <Link href="/leagues" aria-label="Back to competitions" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-white/30"><ChevronLeft size={22} /></Link>
          <Crest logo={competition.logoUrl} size={42} />
          <div className="min-w-0 flex-1"><h1 className="text-lg font-extrabold leading-tight">{competition.name}</h1><p className="text-sm text-white/80">{competition.country}</p></div>
          <select aria-label="Season" value={keyFor(season)} onChange={(event) => setSelection(event.target.value)} className="rounded-full border border-white/30 bg-[#1d2f50] px-2 py-2 text-sm font-bold">
            {state.seasons.map((item) => <option key={keyFor(item)} value={keyFor(item)}>{item.label}</option>)}
          </select>
        </div>
        <nav aria-label="Tournament sections" className="mt-4 grid grid-cols-4">
          {tabs.map((item) => <button type="button" key={item} aria-pressed={tab === item} onClick={() => setTab(item)} className="min-h-14 min-w-0 border-b-[3px] px-1 py-2 text-base font-bold leading-tight sm:min-h-16 sm:text-lg" style={{ borderColor: tab === item ? "#64d99e" : "transparent", opacity: tab === item ? 1 : 0.8 }}>{item}</button>)}
        </nav>
      </div>
    </header>
    <main className={`mx-auto px-3 py-4 ${tab === "Fixtures" ? "max-w-6xl" : "max-w-4xl"}`}>
      {tab === "Group Tables" && <Standings season={season} t={t} />}
      {tab === "Knockout" && <Knockout key={keyFor(season)} matches={season.matches.filter((match) => knockoutRound(match.round))} teams={teams} t={t} finalTrophy={competition.id === IMEC_ID ? "/imec-final-trophy.webp" : null} />}
      {tab === "Fixtures" && (season.matches.length
        ? <FixtureSections key={keyFor(season)} matches={season.matches} teams={teams} t={t} />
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
