"use client";
import { isMatchInProgress, isMatchComplete } from "@/lib/shootout-phase.mjs";
import TeamFixtureList from "./TeamFixtureList";
import fixtureStyles from "./FixtureRefinement.module.css";
import { contrastInk } from "@/lib/design-system.mjs";

import FollowButton from "@/components/FollowButton";
import Link from "next/link";
import CompetitionLink from "@/components/CompetitionLink";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Trophy } from "lucide-react";
import { getTeamCentre, liveMinute, peekTeamCentre } from "@/lib/db";
import { cachePublicMatch } from "@/lib/matchCache";
import { supabase } from "@/lib/supabase";
import { watchPublicRefresh } from "@/lib/public-refresh.mjs";
import { useTheme } from "@/lib/theme";
import MatchNotificationButton from "@/components/MatchNotificationButton";
import { formatMatchDate } from "@/lib/match-date.mjs";
import { matchWinner } from "@/lib/tournament.mjs";
import { competitionHeaderColour } from "@/lib/design-system.mjs";
import { playerAge, squadPosition, profileSeasons, profileSeasonKey } from "@/lib/player-profile.mjs";
import StandingsCard, { StandingsControls } from "@/components/StandingsCard";
import CompetitionFixtureRow from "@/components/CompetitionFixtureRow";
import ProfileAvatar from "@/components/ProfileAvatar";
import { BottomNav, Crest } from "@/components/ui";

const TABS = ["Overview", "Matches", "Table", "Stats", "Squad", "Trophies"];

function withDeadline(promise, milliseconds = 6000) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error("The team request timed out.")), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}
function matchSortValue(match) {
  return `${match.date || "9999-12-31"}T${match.time || "00:00"}`;
}

function dayLabel(date, weekday = true) {
  return formatMatchDate(date, { weekday, fallback: "Date TBC" });
}

function scoreForTeam(match, teamId) {
  return match.home === teamId ? [match.hs, match.as] : [match.as, match.hs];
}

function Photo({ src, name, size = 40, color = "#30343A" }) {
  const initials = name?.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase() || "?";
  return (
    <span className="inline-flex items-center justify-center rounded-full overflow-hidden shrink-0" style={{ width: size, height: size, background: color, color: "#fff", fontSize: size * 0.3, fontWeight: 800 }}>
      {src ? (
        // Supabase public media URLs are administrator-controlled team assets.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} width={size} height={size} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : initials}
    </span>
  );
}

export default function TeamCentre({ id, initialTab = "Overview" }) {
  const { t } = useTheme();
  const router = useRouter();
  const [state, setState] = useState(() => peekTeamCentre(id, { allowStale: true }));
  const [tab, setTab] = useState(initialTab);
  const [loadError, setLoadError] = useState(false);
  const rail = useRef(null);
  function selectTab(value) {
    setTab(value);
    const url = new URL(window.location.href);
    if (value === "Overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", value.toLowerCase());
    window.history.replaceState(null, "", url);
  }
  const hasState = Boolean(state);
  useEffect(() => {
    const parent = rail.current;
    const item = parent?.querySelector('[aria-pressed="true"]');
    if (parent && item) {
      const offset = item.getBoundingClientRect().left - parent.getBoundingClientRect().left;
      if (offset < 0 || offset + item.offsetWidth > parent.clientWidth) parent.scrollLeft += offset - (parent.clientWidth - item.offsetWidth) / 2;
    }
  }, [tab, hasState]);

  const load = useCallback((force = false) => {
    withDeadline(getTeamCentre(id, { force: force === true }))
      .then((result) => { if (result) setState(result); setLoadError(!result); })
      .catch(() => setLoadError(true));
  }, [id]);

  useEffect(() => {
    load();
    let channel, timer;
    const refresh = () => { window.clearTimeout(timer); timer = window.setTimeout(() => load(true), 160); };
    if (supabase) {
      channel = supabase.channel(`team-centre-${id}`)
        .on("postgres_changes", { event: "*", schema: "public", table: "teams", filter: `id=eq.${id}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `team_id=eq.${id}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "team_trophies", filter: `team_id=eq.${id}` }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, refresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "match_statistics" }, refresh)
        .subscribe();
    }
    const stopRefresh = supabase ? watchPublicRefresh(refresh, { interval: 60000 }) : () => {};
    return () => { stopRefresh(); window.clearTimeout(timer); if (channel) supabase.removeChannel(channel); };
  }, [id, load]);

  if (!state) {
    return <TeamPageShell t={t} onBack={() => window.history.length > 1 ? router.back() : router.push("/search")} error={loadError ? "Could not load the team." : ""} onRetry={() => load(true)} />;
  }

  const { team } = state;
  const tabs = TABS.filter((item) => (item !== "Table" || state.tableCompetition) && (item !== "Trophies" || state.trophies.length));
  const activeTab = tabs.includes(tab) ? tab : "Overview";
  return (
    <div className="touchline-public-shell tl-profile-shell" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
      <header className="touchline-public-header tl-profile-header" style={{ background: competitionHeaderColour(team.color), color: "#fff" }}>
        <div className="tl-competition-inner">
          <div className="tl-competition-toolbar">
            <button onClick={() => window.history.length > 1 ? router.back() : router.push("/search")} aria-label="Go back" className="tl-competition-back"><ChevronLeft size={22} /></button>
            <div className="flex-1" />
            <MatchNotificationButton key={team.id} teamId={team.id} color="#fff" compact />
            <FollowButton type="team" id={team.id} name={team.name} logoUrl={team.logoUrl} className="tl-competition-follow" />
          </div>
          <div className="tl-profile-identity">
            <Crest logo={team.logoUrl} label={team.name} size={54} />
            <div className="min-w-0 flex-1"><h1>{team.fullName || team.name}</h1><p>{team.country}</p></div>
          </div>
          <nav ref={rail} aria-label="Club sections" className="touchline-competition-tabs tl-competition-tabrail">
            {tabs.map((item) => <button key={item} aria-pressed={activeTab === item} onClick={() => selectTab(item)}>{item}</button>)}
          </nav>
        </div>
      </header>
      <main className="touchline-public-content tl-profile-main">
        {loadError && <p role="status" className="tl-profile-empty" style={{ color: "var(--tl-color-dim)" }}>Could not refresh. <button onClick={() => load(true)}>Retry</button></p>}
        {activeTab === "Overview" && <Overview state={state} t={t} onMatches={() => selectTab("Matches")} />}
        {activeTab === "Matches" && <Matches state={state} t={t} />}
        {activeTab === "Table" && <Table state={state} t={t} />}
        {activeTab === "Stats" && <Stats state={state} t={t} />}
        {activeTab === "Squad" && <Squad state={state} t={t} />}
        {activeTab === "Trophies" && <Trophies state={state} t={t} />}
      </main>

      <BottomNav t={t} active="Matches" />
    </div>
  );
}

function TeamPageShell({ t, onBack, error, onRetry }) {
  return <div className="touchline-public-shell" style={{ minHeight: "100vh", maxWidth: 480, margin: "0 auto", background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
    <div className="flex items-center px-3" style={{ height: 56, background: "var(--tl-color-card)" }}>
      <button onClick={onBack} aria-label="Go back" className="flex items-center justify-center rounded-full" style={{ width: 38, height: 38, background: "var(--tl-color-pill)" }}><ChevronLeft size={22} /></button>
    </div>
    <div className="flex items-center gap-4 px-5" style={{ height: 132, background: "var(--tl-color-card)" }}>
      <div className="rounded-full" style={{ width: 64, height: 64, background: "var(--tl-color-chip)" }} />
      <div>
        <div className="rounded-md" style={{ width: 176, height: 18, background: "var(--tl-color-chip)" }} />
        <div className="rounded-md" style={{ width: 82, height: 12, background: "var(--tl-color-chip)", marginTop: 10 }} />
      </div>
    </div>
    <div style={{ height: 48, background: "var(--tl-color-card)" }} />
    {error && <div className="mx-3 mt-4 rounded-lg" style={{ padding: 18, background: "var(--tl-color-card)" }}>
      <div style={{ fontSize: "var(--type-emphasis)", fontWeight: 700 }}>{error}</div>
      <button onClick={onRetry} style={{ marginTop: 12, padding: "8px 14px", borderRadius: "var(--tl-radius-control)", background: "var(--tl-color-accent)", color: contrastInk(t.accent), fontSize: "var(--type-body)", fontWeight: 800 }}>Try again</button>
    </div>}
    <BottomNav t={t} active="Matches" />
  </div>;
}

function Card({ t, children, style }) {
  return <section className="tl-profile-card" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)", ...style }}>{children}</section>;
}

function SectionTitle({ children, action, t }) {
  return (
    <div className="flex items-center justify-between" style={{ padding: "13px 14px 9px" }}>
      <h2 style={{ margin: 0, color: "var(--tl-color-text)", fontSize: "var(--type-subheading)", fontWeight: 700 }}>{children}</h2>
      {action && <button onClick={action} aria-label="Open section"><ChevronRight size={19} color={t.dim} /></button>}
    </div>
  );
}

function Overview({ state, t, onMatches }) {
  const { team, matches, teams } = state;
  const ordered = useMemo(() => [...matches].sort((a, b) => matchSortValue(a).localeCompare(matchSortValue(b))), [matches]);
  const nextMatch = ordered.find((match) => match.status === "scheduled" && match.date && match.date >= new Date().toISOString().slice(0, 10));
  const form = [...ordered].filter((match) => isMatchComplete(match)).slice(-5);
  return (
    <>
      {nextMatch && (
        <Card t={t}>
          <SectionTitle t={t}>Next match</SectionTitle>
          <div className="flex items-center justify-between px-5" style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-body)", fontWeight: 700 }}>
            <span>{dayLabel(nextMatch.date)}</span>
            <span className="rounded-full" style={{ background: "var(--tl-color-chip)", padding: "5px 10px", fontSize: "var(--type-badge)" }}>{nextMatch.competitionName}</span>
          </div>
          <TeamMatchLine match={nextMatch} teams={teams} t={t} large />
        </Card>
      )}
      {form.length > 0 && (
        <Card t={t}>
          <SectionTitle t={t} action={onMatches}>Team form</SectionTitle>
          <div className="flex items-start overflow-x-auto no-scrollbar px-4 pb-4" style={{ gap: 22 }}>
            {form.map((match) => {
              const opponentId = match.home === team.id ? match.away : match.home;
              const opponent = teams[opponentId];
              const [scored, conceded] = scoreForTeam(match, team.id);
              const resultColor = match.result === "W" ? "#16814d" : match.result === "L" ? "#b52d35" : "#616975";
              return (
                <Link href={`/match/${match.id}`} key={match.id} onPointerDown={() => cachePublicMatch(match, teams)} onClick={() => cachePublicMatch(match, teams)} className="flex flex-col items-center shrink-0" style={{ gap: 8, width: 48 }}>
                  <span className="rounded-md" style={{ background: resultColor, color: "#fff", padding: "4px 7px", fontSize: "var(--type-label)", fontWeight: 800, whiteSpace: "nowrap" }} title={`${match.result || "Result"}: ${opponent?.name || "Opponent"}`}>{scored} - {conceded}</span>
                  <Crest color={opponent?.color || "#555"} logo={opponent?.logoUrl} label={opponent?.name || "Team"} size={30} ring={t.divider} />
                </Link>
              );
            })}
          </div>
        </Card>
      )}
      {!nextMatch && form.length === 0 && <Card t={t}><p className="tl-profile-empty" style={{ color: "var(--tl-color-dim)" }}>No match records available.</p></Card>}
    </>
  );
}

function Matches({ state, t }) {
  const [season, setSeason] = useState("all");
  const seasons = profileSeasons(state.matches);
  const filtered = state.matches.filter((match) => season === "all" || profileSeasonKey(match) === season);
  const ordered = [...filtered].sort((a, b) => {
    const upcoming = (match) => match.status === "scheduled" || isMatchInProgress(match);
    if (upcoming(a) !== upcoming(b)) return upcoming(a) ? -1 : 1;
    return upcoming(a) ? matchSortValue(a).localeCompare(matchSortValue(b)) : matchSortValue(b).localeCompare(matchSortValue(a));
  });
  return <Card t={t}>
    <div className={`tl-profile-section-head ${fixtureStyles.teamHead}`}><h2>Fixtures and results</h2><select value={season} aria-label="Competition and season" onChange={(event) => setSeason(event.target.value)} style={{ color: "var(--tl-color-text)", background: "var(--tl-color-pill)", borderColor: "var(--tl-color-divider)" }}><option value="all">All competitions</option>{seasons.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></div>
    {ordered.length ? <TeamFixtureList matches={ordered} teams={state.teams} teamId={state.team.id} t={t} /> : <p className="tl-profile-empty" style={{ color: "var(--tl-color-dim)" }}>No fixtures for this selection.</p>}
  </Card>;
}

function TeamMatchLine({ match, teams, t, large = false }) {
  const home = teams[match.home] || { name: "TBD", color: "#555" };
  const away = teams[match.away] || { name: "TBD", color: "#555" };
  const shootoutWinner = match.competitionType === "tournament" && match.shootout ? matchWinner(match) : null;
  const teamDecoration = (teamId) => shootoutWinner && teamId !== shootoutWinner ? "line-through" : undefined;
  const resultColor = { W: "#16814d", L: "#b52d35", D: "#616975" }[match.result];
  const score = match.abandoned ? `${match.hs} - ${match.as} (Abandoned)` : match.status === "scheduled"
    ? (match.time || "TBD")
    : match.status === "postponed"
      ? "Postponed"
      : match.status === "cancelled"
        ? "Cancelled"
        : ["ft", "awarded"].includes(match.status)
          ? `${match.hs} - ${match.as}`
          : liveMinute(match);
  return (
    <Link href={`/match/${match.id}`} onPointerDown={() => cachePublicMatch(match, teams)} onClick={() => cachePublicMatch(match, teams)} className="grid items-center" style={{ gridTemplateColumns: "minmax(0, 1fr) auto minmax(0, 1fr)", gap: large ? 10 : 8, minHeight: large ? 88 : 70, padding: "11px 15px" }}>
      <div className="flex items-center justify-end gap-2 min-w-0">
        <span className="text-right" style={{ color: "var(--tl-color-text)", textDecoration: teamDecoration(match.home), fontSize: large ? 14 : 13, fontWeight: 700, lineHeight: 1.15 }}>{home.name}</span>
        <Crest color={home.color} logo={home.logoUrl} label={home.name} size={large ? 34 : 28} ring={t.divider} />
      </div>
      <div className="text-center">
        <span className="inline-block rounded-md px-2 py-1 tabular-nums" style={{ background: resultColor, color: resultColor ? "#fff" : match.status === "live" ? "var(--tl-color-green)" : "var(--tl-color-text)", fontSize: large ? 16 : 14, fontWeight: 800, whiteSpace: "nowrap" }}>{score}</span>
        {shootoutWinner && <small className="block" style={{ color: "var(--tl-color-dim)" }}>Pen</small>}
      </div>
      <div className="flex items-center gap-2 min-w-0">
        <Crest color={away.color} logo={away.logoUrl} label={away.name} size={large ? 34 : 28} ring={t.divider} />
        <span style={{ color: "var(--tl-color-text)", textDecoration: teamDecoration(match.away), fontSize: large ? 14 : 13, fontWeight: 700, lineHeight: 1.15 }}>{away.name}</span>
      </div>
    </Link>
  );
}

function Table({ state, t }) {
  const [view, setView] = useState("full");
  const competition = state.tableCompetition;
  const title = competition ? [competition.name, competition.sub, competition.groupNumber > 0 ? `Group ${String.fromCharCode(64 + competition.groupNumber)}` : null].filter(Boolean).join(" · ") : "Standings";
  return <><Card t={t}><SectionTitle t={t}>{title}</SectionTitle></Card><StandingsControls view={view} onChange={setView} t={t} />{state.table.length ? <StandingsCard rows={state.table} view={view} t={t} highlightIds={[state.team.id]} /> : <Card t={t}><p className="tl-profile-empty" style={{ color: "var(--tl-color-dim)" }}>No standings available for this club.</p></Card>}</>;
}

function Stats({ state, t }) {
  const s = state.stats;
  const metrics = [
    ["Matches", s.played], ["Wins", s.wins], ["Draws", s.draws], ["Losses", s.losses],
    ["Goals scored", s.goalsFor], ["Goals conceded", s.goalsAgainst], ["Clean sheets", s.cleanSheets],
    ["Avg. shots", s.statMatches ? s.averageShots : null], ["On target", s.statMatches ? s.averageShotsOnTarget : null], ["Avg. corners", s.statMatches ? s.averageCorners : null],
  ];
  return (
    <>
      <Card t={t} style={{ padding: 18 }}>
        <h2 style={{ margin: "0 0 12px", fontSize: "var(--type-subheading)", fontWeight: 800 }}>Team statistics</h2>
        <div style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-label)", marginBottom: 8 }}>Average possession</div>
        {s.statMatches ? <div className="rounded-full overflow-hidden" style={{ height: 24, background: "var(--tl-color-track)" }}>
          <div className="flex items-center px-3 h-full" style={{ width: `${Math.max(0, Math.min(100, s.averagePossession))}%`, background: "var(--tl-color-accent)", color: contrastInk(t.accent), fontWeight: 900 }}>{s.averagePossession}%</div>
        </div> : <p style={{ color: "var(--tl-color-dim)" }}>No match statistics recorded.</p>}
        <p className="tl-profile-note" style={{ color: "var(--tl-color-dim)" }}>All recorded competitions. Averages cover {s.statMatches || 0} completed matches with statistics.</p>
      </Card>
      <Card t={t} style={{ padding: 10 }}>
        <div className="grid" style={{ gridTemplateColumns: "repeat(2, minmax(0, 1fr))" }}>
          {metrics.map(([label, value]) => (
            <div key={label} style={{ padding: "15px 12px", borderBottom: `1px solid var(--tl-color-divider)` }}>
              <div style={{ fontSize: "var(--type-subheading)", fontWeight: 700 }}>{value ?? "Not recorded"}</div>
              <div style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-label)", marginTop: 3 }}>{label}</div>
            </div>
          ))}
        </div>
      </Card>
    </>
  );
}

function Squad({ state, t }) {
  const order = ["Goalkeepers", "Defenders", "Midfielders", "Forwards", "Other players"];
  const grouped = order.map((name) => [name, state.players.filter((player) => squadPosition(player.position) === name)]).filter(([, players]) => players.length);
  return (
    <>
      <p className="tl-profile-note" style={{ color: "var(--tl-color-dim)" }}>Current squad ({state.players.length} players)</p>
      {state.team.coach && (
        <Card t={t}>
          <div className="flex justify-between px-4 pt-4"><strong style={{ fontSize: "var(--type-emphasis)" }}>Coach</strong><span style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-caption)" }}>Age</span></div>
          <PersonRow person={state.team.coach} t={t} />
        </Card>
      )}
      {grouped.map(([name, players]) => (
        <Card t={t} key={name}>
          <div className="flex justify-between px-4 pt-4"><strong style={{ fontSize: "var(--type-emphasis)" }}>{name}</strong><span style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-caption)" }}>Age</span></div>
          {players.map((player) => <PersonRow key={player.id} person={player} t={t} player />)}
        </Card>
      ))}
      {!state.team.coach && grouped.length === 0 && <Card t={t}><p className="tl-profile-empty" style={{ color: "var(--tl-color-dim)" }}>No squad registered.</p></Card>}
    </>
  );
}

function PersonRow({ person, t, player = false }) {
  const age = playerAge(person.dateOfBirth);
  const content = <><ProfileAvatar src={person.photoUrl} size={36} />
      <div className="min-w-0 flex-1"><strong className="tl-profile-person-name">{person.name}</strong>
        <div className="tl-profile-person-meta" style={{ color: "var(--tl-color-dim)" }}>{[person.country || null, player ? person.position : null].filter(Boolean).join(" · ")}</div></div>
      {player && person.number != null && <span className="tl-profile-shirt" style={{ color: "var(--tl-color-dim)", background: "var(--tl-color-pill)" }}>{person.number}</span>}
      <span className="tl-profile-age" style={{ color: "var(--tl-color-dim)" }}>{age ?? ""}</span>{player && <ChevronRight size={16} color={t.dim} />}</>;
  return player ? <Link href={`/player/${person.id}`} className="tl-profile-person" style={{ borderColor: "var(--tl-color-divider)" }}>{content}</Link> : <div className="tl-profile-person" style={{ borderColor: "var(--tl-color-divider)" }}>{content}</div>;
}

function Trophies({ state, t }) {
  const groups = new Map();
  for (const trophy of state.trophies) {
    const key = trophy.name.trim().toLowerCase();
    const group = groups.get(key) || { name: trophy.name, results: new Map() };
    group.imageUrl ||= trophy.imageUrl;
    group.competitionId ||= trophy.competitionId;
    group.country ||= trophy.country;
    const entries = group.results.get(trophy.placement) || [];
    entries.push(trophy);
    group.results.set(trophy.placement, entries);
    groups.set(key, group);
  }
  return (
    <Card t={t}>
      <div className="grid gap-4 p-4">
        {[...groups].map(([key, group]) => (
          <article key={key} className="overflow-hidden rounded-xl" style={{ border: `1px solid var(--tl-color-divider)` }}>
            <div className="flex items-center gap-3 p-4" style={{ background: "var(--tl-color-chip)" }}>
              {group.imageUrl ? <Photo src={group.imageUrl} name={group.name} size={32} color="transparent" /> : <Trophy size={28} color={t.yellow} />}
              <div>
                <h2 className="font-bold">{group.competitionId ? <CompetitionLink competitionId={group.competitionId} href={`/league/${group.competitionId}`}>{group.name}</CompetitionLink> : group.name}</h2>
                {group.country && <p style={{ color: "var(--tl-color-dim)" }}>{group.country}</p>}
              </div>
            </div>
            {[...group.results.keys()].map((placement) => {
              const entries = group.results.get(placement);
              if (!entries?.length) return null;
              const seasons = entries.map(({ season, wonOn }) => season || (wonOn ? dayLabel(wonOn, false) : null)).filter(Boolean);
              return (
                <div key={placement} className="grid grid-cols-[2rem_1fr] gap-3 px-4 py-3">
                  <span className="text-center font-bold tabular-nums" style={{ color: "var(--tl-color-dim)" }}>{entries.length}</span>
                  <div><span className="font-semibold">{placement}</span>{seasons.length > 0 && <span style={{ color: "var(--tl-color-dim)" }}> ({seasons.join(" · ")})</span>}</div>
                </div>
              );
            })}
          </article>
        ))}
      </div>
    </Card>
  );
}
