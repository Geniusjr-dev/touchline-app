"use client";
import { contrastInk } from "@/lib/design-system.mjs";
import { PlayerStatistics, TeamStatistics, PlayerPhoto } from "@/components/CompetitionStatistics";
/* eslint-disable @next/next/no-img-element */

import CompetitionFixtureRow from "@/components/CompetitionFixtureRow";
import CompetitionHeader from "@/components/CompetitionHeader";
import CompetitionLink, { warmCompetition } from "@/components/CompetitionLink";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import CompetitionTable from "@/components/CompetitionTable";
import TournamentCentre from "@/components/TournamentCentre";
import { BottomNav, Crest } from "@/components/ui";
import { getLeagueCentre, peekLeagueCentre } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { watchPublicRefresh } from "@/lib/public-refresh.mjs";
import { useTheme } from "@/lib/theme";
import { competitionHeaderColour } from "@/lib/design-system.mjs";

const TABS = ["Table", "Fixtures", "Player stats", "Team stats", "Transfers", "TOTW", "Seasons"];

function withDeadline(promise, milliseconds = 9000) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error("The competition request timed out.")), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}

function dateLabel(date, includeYear = true) {
  if (!date) return "Date to be confirmed";
  const value = new Date(`${date}T12:00:00`);
  if (Number.isNaN(value.getTime())) return date;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    ...(includeYear ? { year: "numeric" } : {}),
  }).format(value);
}

export default function LeagueCentre({ id, tournamentView, tournamentEdition }) {
  const { t } = useTheme();
  const router = useRouter();
  const openSeason = (seasonId) => { warmCompetition(seasonId); router.push(`/league/${seasonId}`); };
  const [state, setState] = useState(() => peekLeagueCentre(id, { allowStale: true }));
  const [tab, setTab] = useState("Table");
  const [loadError, setLoadError] = useState("");
  const [now, setNow] = useState(0);

  const load = useCallback((force = false) => {
    withDeadline(getLeagueCentre(id, { force: force === true }))
      .then((result) => {
        if (result) setState(result);
        setLoadError(result ? "" : "This competition is unavailable.");
      })
      .catch(() => setLoadError("Could not load the competition."));
  }, [id]);

  useEffect(() => {
    let refreshTimer;
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => load(true), 160);
    };
    load();
    setNow(Date.now());
    const ticker = window.setInterval(() => setNow(Date.now()), 15000);
    let channel;
    if (supabase) {
      channel = supabase.channel(`touchline-competition-${id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "competitions", filter: `id=eq.${id}` }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "competition_teams", filter: `competition_id=eq.${id}` }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "tournament_editions", filter: `competition_id=eq.${id}` }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `competition_id=eq.${id}` }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "events" }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "players" }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "match_statistics" }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "match_lineups" }, scheduleRefresh)
        .subscribe();
    }
    const stopRefresh = supabase ? watchPublicRefresh(scheduleRefresh) : () => {};
    return () => {
      stopRefresh();
      window.clearTimeout(refreshTimer);
      window.clearInterval(ticker);
      if (channel) supabase.removeChannel(channel);
    };
  }, [id, load]);

  if (!state) return <LeagueShell t={t} error={loadError} onRetry={load} />;
  const themeColor = competitionHeaderColour(state.competition.themeColor);
  if (state.competition.competitionType === "tournament") {
    return <TournamentCentre key={`${id}:${tournamentView}:${tournamentEdition}`} state={state} t={t} initialTab={tournamentView} initialEdition={tournamentEdition} now={now} />;
  }

  return (
    <div className="touchline-public-shell league-web" style={{ "--league-card": "var(--tl-color-card)", "--league-text": "var(--tl-color-text)", "--league-muted": "var(--tl-color-dim)", "--league-divider": "var(--tl-color-divider)", "--league-inset": "var(--tl-color-seg)", background: "var(--tl-color-bg)", color: "var(--tl-color-text)", maxWidth: 480, margin: "0 auto", minHeight: "100vh", paddingBottom: 82 }}>
      <nav className="league-web-bar" aria-label="Touchline">
        <Link href="/">Touchline</Link>
        <div><Link href="/">Matches</Link><Link href="/leagues">Leagues</Link></div>
      </nav>
      <CompetitionHeader competition={state.competition} seasons={state.seasons} seasonKey={(season) => season.id} seasonValue={id}
        onSeasonChange={openSeason} followId={id} tabs={TABS} tab={tab} onTabChange={setTab} t={t} />

      <main className="touchline-public-content" style={{ paddingTop: 6 }}>
        {tab === "Table" && <CompetitionTable t={t} competition={state.competition} rows={state.table} />}
        {tab === "Fixtures" && <Fixtures matches={state.matches} teams={state.teams} t={t} now={now} />}
        {tab === "Player stats" && <PlayerStatistics records={state.playerStats} t={t} competition={state.competition} seasons={state.seasons} seasonId={id} themeColor={themeColor} onSeasonChange={openSeason} />}
        {tab === "Team stats" && <TeamStatistics records={state.teamStats} t={t} competition={state.competition} seasons={state.seasons} seasonId={id} themeColor={themeColor} onSeasonChange={openSeason} />}
        {tab === "Transfers" && <div style={{ minHeight: "64vh" }} />}
        {tab === "TOTW" && <TeamOfWeek rounds={state.teamOfWeek} t={t} />}
        {tab === "Seasons" && <Seasons seasons={state.seasons} competition={state.competition} t={t} />}
      </main>

      <div className="league-mobile-navigation"><BottomNav t={t} active="Leagues" /></div>
    </div>
  );
}

function Fixtures({ matches, teams, t, now }) {
  const [grouping, setGrouping] = useState("date");
  const [teamId, setTeamId] = useState("all");
  const [period, setPeriod] = useState(null);
  const filtered = useMemo(() => matches.filter((match) => teamId === "all" || match.home === teamId || match.away === teamId), [matches, teamId]);
  const groups = useMemo(() => {
    const map = new Map();
    filtered.forEach((match) => {
      const key = grouping === "round" ? match.round || "Other fixtures" : match.date || "Date to be confirmed";
      const group = map.get(key) || [];
      group.push(match);
      map.set(key, group);
    });
    return [...map.entries()];
  }, [filtered, grouping]);
  const teamOptions = Object.values(teams).sort((left, right) => left.name.localeCompare(right.name));
  const windows = [...new Set(groups.map(([key]) => {
    const day = Date.parse(key) / 86400000;
    return /^\d{4}-\d{2}-\d{2}$/.test(key) && Number.isFinite(day) ? Math.floor(day / 15) : null;
  }).filter((value) => value !== null))].sort((a, b) => a - b);
  const today = Math.floor(now / (86400000 * 15));
  const activePeriod = windows.includes(period) ? period : windows.find((value) => value >= today) ?? windows.at(-1);
  const periodIndex = windows.indexOf(activePeriod);
  const formatDay = (day) => new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", timeZone: "UTC" }).format(day * 86400000);

  return (
    <div className="league-fixture-panel">
      <div className="league-fixture-controls flex items-center gap-2 px-2 pt-1">
        <div className="league-fixture-modes grid grid-cols-2 flex-1 rounded-full p-1" style={{ background: "var(--tl-color-seg)" }}>
          {["date", "round"].map((option) => (
            <button key={option} type="button" aria-pressed={grouping === option} onClick={() => { setGrouping(option); if (window.matchMedia("(min-width: 900px)").matches) setTeamId("all"); setPeriod(null); }} className="rounded-full" style={segmentStyle(t, grouping === option)}>By {option}</button>
          ))}
          <button type="button" className="league-team-mode rounded-full" aria-pressed={grouping === "team"} onClick={() => { setGrouping("team"); setPeriod(null); }} style={segmentStyle(t, grouping === "team")}>By team</button>
        </div>
        <select className={grouping === "team" ? "" : "league-mobile-team-filter"} aria-label="Filter fixtures by team" value={teamId} onChange={(event) => { setTeamId(event.target.value); setPeriod(null); }} style={filterSelect(t)}>
          <option value="all">All teams</option>
          {teamOptions.map((team) => <option key={team.id} value={team.id}>{team.name}</option>)}
        </select>
      </div>

      {grouping === "date" && periodIndex >= 0 && <div className="league-fixture-period">
        <button type="button" aria-label="Previous fixture period" disabled={periodIndex === 0} onClick={() => setPeriod(windows[periodIndex - 1])}><ChevronLeft size={20} /></button>
        <span>{formatDay(activePeriod * 15)} - {formatDay(activePeriod * 15 + 14)}</span>
        <button type="button" aria-label="Next fixture period" disabled={periodIndex === windows.length - 1} onClick={() => setPeriod(windows[periodIndex + 1])}><ChevronRight size={20} /></button>
      </div>}
      {!groups.length && <EmptyCard t={t}>No fixtures match this filter.</EmptyCard>}
      {groups.map(([key, group]) => (
        <section key={key} className={`league-fixture-group mx-2 my-3 rounded-2xl overflow-hidden${grouping === "date" && Number.isFinite(Date.parse(key)) && Math.floor(Date.parse(key) / (86400000 * 15)) !== activePeriod ? " league-outside-period" : ""}`} style={{ background: "var(--tl-color-card)" }}>
          <div className="league-fixture-date flex items-center px-3 py-2" style={{ borderBottom: `1px solid var(--tl-color-divider)` }}>
            <span style={{ color: "var(--tl-color-text)", fontSize: "var(--type-body)", fontWeight: 650 }}>{grouping !== "round" && key !== "Date to be confirmed" ? dateLabel(key) : key}</span>
          </div>
          {group.map((match, index) => <CompetitionFixtureRow key={match.id} match={match} teams={teams} t={t} now={now} first={index === 0} detail={match.round || dateLabel(match.date, false)} />)}
        </section>
      ))}
    </div>
  );
}

function TeamOfWeek({ rounds, t }) {
  const [roundLabel, setRoundLabel] = useState(rounds.at(-1)?.label || "");
  useEffect(() => {
    if (!rounds.some((round) => round.label === roundLabel)) setRoundLabel(rounds.at(-1)?.label || "");
  }, [roundLabel, rounds]);
  if (!rounds.length) return <EmptyCard t={t}>Team of the Week will appear after completed matches with recorded lineups.</EmptyCard>;
  const selectedRound = rounds.find((round) => round.label === roundLabel) || rounds.at(-1);
  const groups = {
    forward: selectedRound.players.filter((player) => player.positionGroup === "forward"),
    midfielder: selectedRound.players.filter((player) => player.positionGroup === "midfielder"),
    defender: selectedRound.players.filter((player) => player.positionGroup === "defender"),
    goalkeeper: selectedRound.players.filter((player) => player.positionGroup === "goalkeeper"),
  };

  return (
    <div style={{ padding: "7px 8px 10px" }}>
      <div className="flex items-center justify-between" style={{ margin: "0 4px 9px" }}>
        <div><h2 style={{ margin: 0, fontSize: "var(--type-subheading)" }}>Team of the Week</h2><div style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-caption)", marginTop: 3 }}>Touchline rating</div></div>
        <select value={selectedRound.label} onChange={(event) => setRoundLabel(event.target.value)} style={filterSelect(t)}>{rounds.map((round) => <option key={round.label} value={round.label}>{round.label}</option>)}</select>
      </div>
      <div className="relative overflow-hidden rounded-lg" style={{ minHeight: 610, padding: "30px 10px 24px", background: "#087447", border: "1px solid rgba(255,255,255,0.18)" }}>
        <PitchLines />
        <TotwRow players={groups.forward} t={t} />
        <TotwRow players={groups.midfielder} t={t} />
        <TotwRow players={groups.defender} t={t} />
        <TotwRow players={groups.goalkeeper} t={t} />
      </div>
      <p style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-caption)", lineHeight: 1.5, margin: "10px 5px 0" }}>Ratings use recorded lineups, goals, assists, cards, clean sheets and match results.</p>
    </div>
  );
}

function TotwRow({ players, t }) {
  if (!players.length) return <div style={{ minHeight: 132 }} />;
  return <div className="relative flex items-start justify-around" style={{ minHeight: 132, zIndex: 2 }}>{players.map((player) => (
    <div key={player.id} className="flex flex-col items-center" style={{ width: `${Math.min(30, 94 / players.length)}%`, minWidth: 62 }}>
      <div className="relative">
        <PlayerPhoto player={player} size={54} t={t} light />
        <span className="absolute rounded-full" style={{ right: -9, top: -5, background: player.rating >= 8 ? "#1275DF" : player.rating >= 7 ? "#20A867" : "#E08B21", color: contrastInk(player.rating >= 8 ? "#1275DF" : player.rating >= 7 ? "#20A867" : "#E08B21"), padding: "4px 6px", fontSize: "var(--type-badge)", fontWeight: 900, border: "2px solid rgba(255,255,255,0.8)" }}>{player.rating.toFixed(1)}</span>
      </div>
      <div className="flex items-center gap-1 rounded-full" style={{ marginTop: 5, padding: "4px 7px", background: "rgba(0,0,0,0.62)", maxWidth: "100%" }}>
        {player.team && <Crest color={player.team.color} logo={player.team.logoUrl} label={player.team.name} size={15} ring="rgba(255,255,255,0.3)" />}
        <span className="truncate" style={{ color: "#FFFFFF", fontSize: "var(--type-badge)", fontWeight: 800 }}>{player.name}</span>
      </div>
    </div>
  ))}</div>;
}

function PitchLines() {
  return <div aria-hidden="true" className="absolute inset-3" style={{ border: "2px solid rgba(255,255,255,0.27)", borderRadius: 2 }}><span className="absolute left-0 right-0" style={{ top: "50%", height: 2, background: "rgba(255,255,255,0.27)" }} /><span className="absolute rounded-full" style={{ left: "50%", top: "50%", width: 84, height: 84, transform: "translate(-50%,-50%)", border: "2px solid rgba(255,255,255,0.27)" }} /><span className="absolute" style={{ left: "25%", right: "25%", top: 0, height: 72, border: "2px solid rgba(255,255,255,0.27)", borderTop: 0 }} /><span className="absolute" style={{ left: "25%", right: "25%", bottom: 0, height: 72, border: "2px solid rgba(255,255,255,0.27)", borderBottom: 0 }} /></div>;
}

function Seasons({ seasons, t }) {
  if (!seasons.length) return <EmptyCard t={t}>No editions recorded.</EmptyCard>;

  return (
    <div className="league-seasons-grid">
      {seasons.map((season) => (
        <CompetitionLink
          key={season.id}
          competitionId={season.id}
          href={`/league/${season.id}`}
          className="league-season-card block rounded-lg active:opacity-70"
          style={{ background: "var(--tl-color-card)", border: `1px solid var(--tl-color-divider)` }}
        >
          <h2 style={{ margin: 0, fontSize: "var(--type-emphasis)", fontWeight: 700 }}>
            {season.label}
          </h2>
          {season.winner ? (
            <div className="league-season-teams">
              <SeasonTeam row={season.winner} label={season.completed ? "Winner" : "Current leader"} t={t} />
              <SeasonTeam row={season.runnerUp} label={season.completed ? "Runner-up" : "Second place"} t={t} />
            </div>
          ) : (
            <p style={{ margin: "24px 0 0", color: "var(--tl-color-dim)", fontSize: "var(--type-label)" }}>
              No table yet.
            </p>
          )}
        </CompetitionLink>
      ))}
      <style jsx global>{`
        .league-seasons-grid {
          display: grid;
          grid-template-columns: minmax(0, 1fr);
          gap: 14px;
          padding: 12px 8px;
        }
        .league-season-card { min-width: 0; padding: 20px 16px; }
        .league-season-teams { display: grid; gap: 20px; margin-top: 26px; }
        @media (min-width: 900px) {
          .league-seasons-grid {
            grid-template-columns: repeat(3, minmax(0, 1fr));
            padding-inline: 0;
          }
        }
      `}</style>
    </div>
  );
}

function SeasonTeam({ row, label, t }) {
  if (!row) return null;
  return (
    <div className="flex items-center gap-2.5 min-w-0">
      <Crest logo={row.logoUrl} label={row.name} size={32} ring={t.divider} />
      <span className="min-w-0" style={{ overflowWrap: "anywhere" }}>
        <span className="block" style={{ fontSize: "var(--type-body)" }}>{row.name}</span>
        <span className="block" style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-caption)" }}>{label}</span>
      </span>
    </div>
  );
}

function segmentStyle(t, active) {
  return { minHeight: 38, border: 0, background: active ? t.segActive : "transparent", color: active ? t.text : t.dim, fontSize: "var(--type-body)", fontWeight: 800, cursor: "pointer", textTransform: "capitalize" };
}

function filterSelect(t) {
  return { maxWidth: 138, minHeight: 43, borderRadius: 999, border: `1px solid ${t.pillBorder}`, background: t.pill, color: t.text, padding: "0 12px", fontSize: "var(--type-label)", fontWeight: 800, outline: "none" };
}

function EmptyCard({ t, children }) {
  return <div className="mx-2 my-3 rounded-lg text-center" style={{ padding: "30px 20px", background: "var(--tl-color-card)", color: "var(--tl-color-dim)", fontSize: "var(--type-body)", lineHeight: 1.5 }}>{children}</div>;
}

function LeagueShell({ t, error, onRetry }) {
  return (
    <div style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)", minHeight: "100vh", paddingBottom: 82 }}>
      {error ? (
        <main className="mx-auto max-w-4xl px-4 py-6">
          <div className="rounded-lg p-5 text-center" style={{ background: "var(--tl-color-card)" }}>
            <p role="alert">{error}</p>
            <button type="button" onClick={() => onRetry(true)} className="mt-3 rounded-full px-4 py-2 font-bold" style={{ background: "var(--tl-color-accent)", color: contrastInk(t.accent) }}>Try again</button>
            <Link href="/leagues" className="mt-3 block text-sm font-semibold">Back to leagues</Link>
          </div>
        </main>
      ) : (
        <main aria-busy="true" aria-label="Loading competition" className="mx-auto max-w-4xl px-3 py-4">
          <div aria-hidden="true" className="space-y-3">
            <div className="h-28 rounded-xl" style={{ background: "var(--tl-color-seg)" }} />
            <div className="h-10 rounded-full" style={{ background: "var(--tl-color-seg)" }} />
            <div className="rounded-xl p-3" style={{ background: "var(--tl-color-card)" }}>
              {[0, 1, 2, 3].map((row) => <div key={row} className="my-3 h-7 rounded-md" style={{ background: "var(--tl-color-seg)" }} />)}
            </div>
          </div>
        </main>
      )}
      <BottomNav t={t} active="Leagues" />
    </div>
  );
}
