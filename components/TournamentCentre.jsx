"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ChevronLeft, Trophy } from "lucide-react";
import { BottomNav, Crest } from "@/components/ui";
import { IMEC_ID } from "@/lib/competition-name.mjs";
import { formatMatchDate as dated } from "@/lib/match-date.mjs";
import { fixtureStages, knockoutRound, matchWinner, qualification, seasonFinal, shootoutLoser } from "@/lib/tournament.mjs";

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

function GroupCard({ title, rows, statuses, directOnly = false, view, t }) {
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
        const directPlace = status === "direct" || (directOnly && status === "provisional");
        const color = directPlace ? "#23ad67" : status ? "#f5c518" : "transparent";
        const gd = row.gf - row.ga;
        const values = { PL: row.pl, W: row.w, D: row.d, L: row.l, "+/-": `${row.gf}-${row.ga}`, GD: gd > 0 ? `+${gd}` : gd, PTS: row.pts, Form: row.form?.slice(-5).join(" ") || "┬À" };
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

function Standings({ season, t, isImec }) {
  const [view, setView] = useState("Full");
  const groups = season.groupTables || [];
  const groupMatches = season.matches.filter((match) => match.groupNumber && !knockoutRound(match.round));
  const complete = season.completed || (groupMatches.length > 0 && groupMatches.every(finished) &&
    groups.every(({ rows }) => rows.length > 1 && rows.every((row) => row.pl >= rows.length - 1)));
  const result = qualification(groups, season.knockout_slots, complete);
  const directOnly = Number(season.knockout_slots) === groups.length * 2;
  const qualificationLabel = isImec ? "Qualification to 1/8 Finals"
    : directOnly && groups.length === 4 ? "Qualification to the quarter-finals"
    : "Qualification to the next stage";
  if (!groups.length) return <Empty t={t}>No group standings yet.</Empty>;
  return <>
    <div className="mb-4"><Controls label="Table view" options={["Short", "Full", "Form"]} selected={view} onChange={setView} t={t} /></div>
    {groups.map(({ group, rows }) => <GroupCard key={group} title={`Grp. ${String.fromCharCode(64 + group)}`} rows={rows} statuses={result.status} directOnly={directOnly} view={view} t={t} />)}
    {result.ranked.length > 0 && <GroupCard title="Best third-placed teams" rows={result.ranked} statuses={result.status} view={view} t={t} />}
    <div translate="no" className="space-y-2 px-1 text-sm" style={{ color: t.dim }}>
      <p><span className="mr-2 inline-block h-3 w-3 rounded-sm bg-[#23ad67]" />{qualificationLabel}</p>
      {(isImec ? result.wanted > 0 : !directOnly) && <p><span className="mr-2 inline-block h-3 w-3 rounded-sm bg-[#f5c518]" />{isImec ? "Possible qualification to 1/8 Finals" : "Third-place or provisional qualification"}</p>}
      {!isImec && result.wanted > 0 && <p>{result.wanted} third-placed {result.wanted === 1 ? "team advances" : "teams advance"}; ranked by points, goal difference, then goals scored.</p>}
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
  const date = dated(match.date);
  return <Link href={`/match/${match.id}`} aria-label={[label || match.round, `${teamName(teams, match.home)} vs ${teamName(teams, match.away)}`].filter(Boolean).join(", ")}
    className="block w-44 rounded-xl border px-2 py-2 text-center leading-tight shadow-sm hover:brightness-95 sm:w-48"
    style={{ background: t.card, borderColor: t.divider }}>
    <div className="grid grid-cols-2 gap-x-2 gap-y-1">
      {[["home", "hs"], ["away", "as"]].map(([side, score]) => {
        const id = match[side];
        const name = teamName(teams, id);
        return <div key={side} className="row-span-3 grid min-w-0 grid-rows-subgrid justify-items-center">
          <TeamMark id={id} teams={teams} t={t} size={22} />
          <strong title={name} className={`w-full break-words text-xs ${id && id === loser ? "line-through" : ""}`}
            style={{ color: id && id === loser ? t.dim : t.text }}>{name}</strong>
          {scored && <span className="text-xs font-bold tabular-nums">{match[score]}</span>}
        </div>;
      })}
    </div>
    <p className="mt-1 text-[10px]" style={{ color: t.dim }}>{[match.abandoned ? "Abandoned" : match.shootout ? "PEN" : null, date, !scored && match.time].filter(Boolean).join(" ┬À ")}</p>
    {match.venueName && <p className="mt-0.5 text-[10px]" style={{ color: t.dim }}>{match.venueName}</p>}
    {label && <span className={`mt-1 inline-block rounded px-1.5 py-0.5 text-[9px] font-extrabold uppercase ${label === "Final" ? "bg-amber-200 text-amber-950" : "bg-sky-200 text-sky-950"}`}>{label}</span>}
  </Link>;
}

function Knockout({ matches, teams, t, finalTrophy }) {
  const viewport = useRef(null);
  const stages = fixtureStages(matches);
  const finals = stages.find(({ title }) => title === "Final")?.matches || [];
  const bronze = stages.find(({ title }) => title === "Bronze final")?.matches || [];
  const rounds = stages.filter(({ title }) => title !== "Final" && title !== "Bronze final");
  const winner = finals.length === 1 ? matchWinner(finals[0]) : null;
  const columnCount = rounds.length * 2 + 1;
  const columns = Array.from({ length: columnCount }, () => []);
  const links = [];
  let targets = finals.map((match) => ({ match, column: rounds.length, side: null }));
  columns[rounds.length] = targets;

  // Place confirmed feeders by winner. Before teams qualify, use the scheduled
  // order only for a complete round feeding still-vacant slots.
  for (let index = rounds.length - 1; index >= 0; index--) {
    const round = rounds[index];
    const next = [];
    const remaining = targets.flatMap((target) => ["home", "away"].map((slot) => ({ target, slot })));
    const feeds = round.matches.map((match) => {
      const qualified = matchWinner(match);
      const slot = qualified ? remaining.findIndex(({ target, slot }) => target.match[slot] === qualified) : -1;
      return slot < 0 ? null : remaining.splice(slot, 1)[0];
    });
    const canPlacePending = targets.length * 2 === round.matches.length;
    round.matches.forEach((match, position) => {
      const pending = canPlacePending && !matchWinner(match) && !finished(match);
      const free = pending ? remaining.findIndex(({ target, slot }) => !target.match[slot]) : -1;
      const feed = feeds[position] || (free < 0 ? null : remaining.splice(free, 1)[0]);
      const side = feed?.target.side ?? (feed ? (feed.slot === "home" ? -1 : 1) : position < Math.ceil(round.matches.length / 2) ? -1 : 1);
      const column = rounds.length + side * (rounds.length - index);
      const order = feed ? targets.indexOf(feed.target) * 2 + Number(feed.slot === "away") : targets.length * 2 + position;
      const entry = { match, column, side, order };
      next.push(entry);
      columns[column].push(entry);
      if (feed) links.push({ from: entry, to: feed.target });
    });
    targets = next.sort((a, b) => a.order - b.order);
  }

  const cardSpacing = 188;
  const height = Math.max(500, ...columns.map((entries) => entries.length * cardSpacing + 20),
    (finals.length + bronze.length) * cardSpacing * 2);
  columns.forEach((entries, column) => {
    if (column === rounds.length) return;
    entries.sort((a, b) => a.order - b.order);
    entries.forEach((entry, index) => { entry.y = height * (index + 0.5) / entries.length; });
  });
  columns[rounds.length].forEach((entry, index) => { entry.y = height / 2 + index * cardSpacing; });

  useEffect(() => {
    const element = viewport.current;
    if (element) element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
  }, [columnCount]);

  if (!stages.length) return <Empty t={t}>No knockout matches yet.</Empty>;
  const x = (entry) => 100 * (entry.column + 0.5) / columnCount;
  return <div ref={viewport} tabIndex={0} aria-label="Knockout bracket, scroll horizontally to see all rounds"
    className="overflow-x-auto rounded-2xl border" style={{ background: t.card, borderColor: t.divider }}>
    <div className="relative" style={{ minWidth: columnCount * 208, height: height + 36 }}>
      <div className="grid h-9 items-center text-center text-[11px] font-bold" style={{ gridTemplateColumns: `repeat(${columnCount}, minmax(0, 1fr))`, color: t.dim }}>
        {[...rounds, { title: "Final" }, ...rounds.slice().reverse()].map(({ title }, index) => <span key={index}>{title}</span>)}
      </div>
      <div className="relative" style={{ height }}>
        <svg aria-hidden="true" className="pointer-events-none absolute inset-0 h-full w-full" viewBox={`0 0 100 ${height}`} preserveAspectRatio="none">
          {links.map(({ from, to }) => {
            const middle = (x(from) + x(to)) / 2;
            return <path key={from.match.id} d={`M ${x(from)} ${from.y} H ${middle} V ${to.y} H ${x(to)}`}
              fill="none" stroke={t.divider} strokeWidth={2} vectorEffect="non-scaling-stroke" />;
          })}
        </svg>
        <div className="absolute left-1/2 flex w-28 -translate-x-1/2 flex-col items-center gap-1 text-center" style={{ bottom: height / 2 + 98 }}>
          {finalTrophy ? <Image src={finalTrophy} alt="IMEC trophy" width={255} height={320} unoptimized className="h-24 w-auto object-contain drop-shadow-md" />
            : <Trophy aria-hidden="true" className="h-16 w-16" style={{ color: t.dim }} />}
          <span className="text-[10px] font-extrabold uppercase tracking-wider" style={{ color: t.dim }}>Champion</span>
          {winner && <><TeamMark id={winner} teams={teams} t={t} size={22} /><strong className="text-xs">{teamName(teams, winner)}</strong></>}
        </div>
        {columns.flat().map((entry) => <div key={entry.match.id} className="absolute -translate-x-1/2 -translate-y-1/2" style={{ left: `${x(entry)}%`, top: entry.y }}>
          <BracketMatch match={entry.match} teams={teams} t={t} label={entry.side === null ? "Final" : null} />
        </div>)}
        {bronze.length > 0 && <div className="absolute left-1/2 flex -translate-x-1/2 flex-col gap-3" style={{ top: height / 2 + Math.max(1, finals.length) * cardSpacing - 80 }}>
          {bronze.map((match) => <BracketMatch key={match.id} match={match} teams={teams} t={t} label="Bronze final" />)}
        </div>}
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
    <main className={`mx-auto px-3 py-4 ${tab === "Knockout" ? "max-w-[100rem]" : "max-w-4xl"}`}>
      {tab === "Group Tables" && <Standings season={season} t={t} isImec={competition.id === IMEC_ID} />}
      {tab === "Knockout" && <Knockout key={keyFor(season)} matches={season.matches.filter((match) => knockoutRound(match.round))} teams={teams} t={t} finalTrophy={competition.id === IMEC_ID ? "/imec-final-trophy.webp" : null} />}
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
    matches={season.matches.filter((match) => knockoutRound(match.round))}
    teams={teams} t={t}
    finalTrophy={competition.id === IMEC_ID ? "/imec-final-trophy.webp" : null} />;
}
