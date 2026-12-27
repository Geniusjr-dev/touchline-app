"use client";
import { contrastInk } from "@/lib/design-system.mjs";
import StandingsCard, { StandingsControls } from "@/components/StandingsCard";
import { leagueScopedRows, qualificationMarker, qualificationDisplayLabel } from "@/lib/standings-display.mjs";
import { competitionPagePath } from "@/lib/home-fixtures.mjs";
import CompetitionLink, { warmCompetition } from "@/components/CompetitionLink";
import FollowButton from "@/components/FollowButton";
import lineupStyles from "./MatchLineup.module.css";
import CaptainBadge from "@/components/CaptainBadge";
import { lineupEventAnnotations, lineupCardMarkers, lineupSubstitutionLabel } from "@/lib/lineup-event-annotations.mjs";
import { isMatchInProgress, isMatchComplete, publicMatchStatus, shootoutSummary } from "@/lib/shootout-phase.mjs";
import { shootoutLoser } from "@/lib/tournament.mjs";
import ShootoutFacts from "@/components/ShootoutFacts";
import { matchFactsSections, matchFactsTimeline } from "@/lib/match-facts.mjs";
import { useCallback, useState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronLeft, Share2, MapPin, Calendar, Disc3, ArrowUp, ArrowDown, X } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { announcedStoppageMinutes, EMPTY_MATCH_STATS, formatMatchClock, getLeagueCentre, getMatch, peekMatch, getMatchTable, getTournamentBracket, peekTournamentBracket, matchHasStandings } from "@/lib/db";
import { cachePublicMatch, readPublicMatch } from "@/lib/matchCache";
import { DEFAULT_FORMATION, getFormationSlots } from "@/lib/formations";
import { supabase } from "@/lib/supabase";
import { watchPublicRefresh } from "@/lib/public-refresh.mjs";
import { Crest, BottomNav } from "@/components/ui";
import MatchNotificationButton from "@/components/MatchNotificationButton";
import { TournamentKnockout } from "@/components/TournamentCentre";
import { editionQualification, knockoutRound } from "@/lib/tournament.mjs";

const TABS_PRE = ["Preview", "Lineup", "Table", "Stats", "H2H"];
const TABS_LIVE = ["Facts", "Commentary", "Lineup", "Table", "Stats", "H2H"];

function withDeadline(promise, milliseconds = 6000) {
  let timeoutId;
  const timeout = new Promise((_, reject) => {
    timeoutId = window.setTimeout(() => reject(new Error("The match request timed out.")), milliseconds);
  });
  return Promise.race([promise, timeout]).finally(() => window.clearTimeout(timeoutId));
}

function goalsBySide(events, side) {
  return (events || []).filter((e) => e.type === "goal" && e.side === side).length;
}

function hasKnownScorer(player) {
  const name = player?.trim().toLowerCase();
  return Boolean(name && !["unknown", "unknown scorer", "unknown player", "n/a", "na"].includes(name));
}

const readableTextColor = contrastInk;

function MonoFootball({ size = 14, color = "#FFFFFF" }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 512 512" width={size} height={size} style={{ display: "inline-block", flex: "0 0 auto", color }}>
      {/* Font Awesome Free futbol icon, used as a fixed monochrome match symbol. */}
      <path fill="currentColor" d="M417.3 360.1l-71.6-4.8c-5.2-.3-10.3 1.1-14.5 4.2s-7.2 7.4-8.4 12.5l-17.6 69.6C289.5 445.8 273 448 256 448s-33.5-2.2-49.2-6.4L189.2 372c-1.3-5-4.3-9.4-8.4-12.5s-9.3-4.5-14.5-4.2l-71.6 4.8c-17.6-27.2-28.5-59.2-30.4-93.6L125 228.3c4.4-2.8 7.6-7 9.2-11.9s1.4-10.2-.5-15l-26.7-66.6C128 109.2 155.3 89 186.7 76.9l55.2 46c4 3.3 9 5.1 14.1 5.1s10.2-1.8 14.1-5.1l55.2-46c31.3 12.1 58.7 32.3 79.6 57.9l-26.7 66.6c-1.9 4.8-2.1 10.1-.5 15s4.9 9.1 9.2 11.9l60.7 38.2c-1.9 34.4-12.8 66.4-30.4 93.6zM256 512A256 256 0 1 0 256 0a256 256 0 1 0 0 512zm14.1-325.7c-8.4-6.1-19.8-6.1-28.2 0L194 221c-8.4 6.1-11.9 16.9-8.7 26.8l18.3 56.3c3.2 9.9 12.4 16.6 22.8 16.6h59.2c10.4 0 19.6-6.7 22.8-16.6l18.3-56.3c3.2-9.9-.3-20.7-8.7-26.8l-47.9-34.8z" />
    </svg>
  );
}

function goalTypeSuffix(goalType) {
  if (goalType === "penalty") return " (Pen)";
  if (goalType === "own_goal") return " (OG)";
  if (goalType === "free_kick") return " (FK)";
  return "";
}

function goalTypeName(goalType) {
  if (goalType === "penalty") return "Penalty";
  if (goalType === "own_goal") return "Own goal";
  if (goalType === "free_kick") return "Free kick";
  return null;
}

function matchDateLabel(dateKey, kickoff) {
  if (!dateKey) return kickoff || "Date to be confirmed";
  const matchDate = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(matchDate.getTime())) return [dateKey, kickoff].filter(Boolean).join(" ");
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const difference = Math.round((matchDate.getTime() - today.getTime()) / 86400000);
  const day = difference === 0
    ? "Today"
    : difference === 1
      ? "Tomorrow"
      : difference === -1
        ? "Yesterday"
        : matchDate.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short", year: matchDate.getFullYear() === today.getFullYear() ? undefined : "numeric" });
  return [day, kickoff].filter(Boolean).join(" ");
}

function matchCountdownLabel(dateKey) {
  if (!dateKey) return "";
  const matchDate = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(matchDate.getTime())) return "";
  const today = new Date();
  today.setHours(12, 0, 0, 0);
  const days = Math.round((matchDate.getTime() - today.getTime()) / 86400000);
  if (days === 0) return "Today";
  if (days === 1) return "Tomorrow";
  if (days > 1) return `${days} days`;
  return "";
}

function matchStageLabel(match) {
  if (match.round) return match.round;
  if (match.competitionType === "tournament" && match.groupNumber) {
    return `Group ${String.fromCharCode(64 + Number(match.groupNumber))}`;
  }
  return "";
}

function statsAvailableForMatch(match, now) {
  if (!match) return false;
  if (["live", "ht", "et_live", "et_ht", "ft"].includes(match.status)) return true;
  if (match.status !== "scheduled" || !match.date || !match.time || !now) return false;
  const kickoffTime = new Date(`${match.date}T${match.time}`).getTime();
  if (!Number.isFinite(kickoffTime)) return false;
  return now >= kickoffTime - 30 * 60 * 1000;
}

function LiveMatchClock({ match, theme, announcedStoppage }) {
  const [clockNow, setClockNow] = useState(() => Date.now());
  useEffect(() => {
    const ticker = window.setInterval(() => setClockNow(Date.now()), 1000);
    return () => window.clearInterval(ticker);
  }, []);
  return (
    <span className="inline-flex items-center gap-1.5" style={{ color: theme.red, fontSize: "var(--type-caption)", fontWeight: 700, marginTop: 3 }}>
      <span className="inline-block rounded-full" style={{ width: 6, height: 6, background: theme.red }} />
      {match.status === "et_live" ? "ET " : ""}{formatMatchClock(match, clockNow)}{announcedStoppage ? ` (+${announcedStoppage} added)` : ""}
    </span>
  );
}

function scorerLineupPlayer(event, lineup) {
  const players = [...(lineup?.starters || []), ...(lineup?.substitutes || [])];
  if (event.playerId) {
    const playerById = players.find((player) => player.id === event.playerId);
    if (playerById) return playerById;
  }
  const eventName = String(event.player || "").trim().toLocaleLowerCase();
  return players.find((player) => [player.name, player.displayName]
    .filter(Boolean)
    .some((name) => String(name).trim().toLocaleLowerCase() === eventName)) || null;
}

function scorerSummary(events, side, lineup) {
  const grouped = new Map();
  (events || []).filter((event) => event.type === "goal" && event.side === side && hasKnownScorer(event.player)).forEach((event) => {
    const lineupPlayer = scorerLineupPlayer(event, lineup);
    const player = lineupPlayer?.displayName || lineupPlayer?.name || event.player.trim();
    const minute = `${fotMobMinuteLabel(event.min || `${event.displayMinute || 1}'`)}${goalTypeSuffix(event.goalType)}`;
    if (!grouped.has(player)) grouped.set(player, []);
    grouped.get(player).push(minute);
  });
  return [...grouped.entries()].map(([player, minutes]) => `${player} ${minutes.join(", ")}`);
}

export default function MatchCentre({ id }) {
  const { t } = useTheme();
  const router = useRouter();
  const [state, setState] = useState(() => peekMatch(id, { allowStale: true }));
  const [tab, setTab] = useState(null);
  const [loadError, setLoadError] = useState("");
  const [availabilityNow, setAvailabilityNow] = useState(0);
  const refreshTimerRef = useRef(null);
  const tableRequestRef = useRef("");
  const tableRowsRef = useRef(new Map());
  const tabStripRef = useRef(null);
  const tabSwipeRef = useRef(null);
  const goBack = () => {
    if (window.history.length > 1) router.back();
    else router.push("/");
  };

  const load = useCallback(async (force = false) => {
    try {
      const next = await withDeadline(getMatch(id, { force }));
      if (!next?.match) {
        setLoadError("This match is unavailable.");
        return;
      }
      const table = tableRowsRef.current.get(next.match.id) || [];
      const updated = { ...next, detail: { ...(next.detail || {}), table } };
      setState(updated);
      setLoadError("");
      cachePublicMatch(updated.match, updated.teams, updated.detail);
    } catch {
      setLoadError("The match could not be refreshed. Check your connection and try again.");
    }
  }, [id]);

  const scheduleRefresh = useCallback(() => {
    window.clearTimeout(refreshTimerRef.current);
    refreshTimerRef.current = window.setTimeout(() => load(true), 140);
  }, [load]);

  async function shareMatch() {
    const shareData = { title: "Touchline match", url: window.location.href };
    if (navigator.share) {
      await navigator.share(shareData).catch(() => {});
      return;
    }
    await navigator.clipboard?.writeText(window.location.href).catch(() => {});
  }

  useEffect(() => {
    const savedTab = new URLSearchParams(window.location.search).get("tab");
    setTab([...TABS_PRE, ...TABS_LIVE, "Knockout"].find((item) => item.toLowerCase() === savedTab) || null);
    const cached = peekMatch(id, { allowStale: true }) || readPublicMatch(id);
    if (cached?.match) setState(cached);
    load();
    let ch;
    if (supabase) {
      ch = supabase.channel("m-" + id)
        .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `match_id=eq.${id}` }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `id=eq.${id}` }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "match_statistics", filter: `match_id=eq.${id}` }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "match_lineups", filter: `match_id=eq.${id}` }, scheduleRefresh)
        .subscribe();
    }
    const stopRefresh = supabase ? watchPublicRefresh(scheduleRefresh, { interval: 30000 }) : () => {};
    return () => {
      stopRefresh();
      window.clearTimeout(refreshTimerRef.current);
      if (ch) supabase.removeChannel(ch);
    };
  }, [id, load, scheduleRefresh]);

  useEffect(() => {
    const updateAvailability = () => setAvailabilityNow(Date.now());
    updateAvailability();
    const ticker = window.setInterval(updateAvailability, 30000);
    return () => window.clearInterval(ticker);
  }, []);

  useEffect(() => {
    const match = state?.match;
    if (!matchHasStandings(match)) return;
    const signature = `${match.id}:${match.status}:${match.hs}:${match.as}:${Math.floor(Date.now() / 30000)}`;
    if (tableRequestRef.current === signature) return;
    tableRequestRef.current = signature;
    getMatchTable(match).then((table) => {
      if (tableRequestRef.current !== signature) return;
      tableRowsRef.current.set(match.id, table);
      setState((current) => {
        if (current?.match?.id !== match.id) return current;
        const updated = { ...current, detail: { ...(current.detail || {}), table } };
        cachePublicMatch(updated.match, updated.teams, updated.detail);
        return updated;
      });
    }).catch(() => {
      if (tableRequestRef.current === signature) tableRequestRef.current = "";
    });
  }, [state?.match]);

  const competitionId = state?.match?.competitionId;
  const competitionType = state?.match?.competitionType;
  useEffect(() => {
    if (["league", "tournament"].includes(competitionType)) warmCompetition(competitionId);
  }, [competitionId, competitionType]);

  if (!state) return <MatchPageShell t={t} onBack={goBack} error={loadError} onRetry={load} />;
  const { match: m, teams, detail: d } = state;
  if (!m) return <MatchPageShell t={t} onBack={goBack} error="Match not found." onRetry={load} />;

  const penalties = shootoutSummary(m);
  const loser = shootoutLoser(m);
  const h = teams[m.home] || { name: "TBD", color: "#555" };
  const a = teams[m.away] || { name: "TBD", color: "#555" };
  const homeKitColor = m.homeKitColor || h.color || "#18A558";
  const awayKitColor = m.awayKitColor || a.color || "#2563EB";
  const live = isMatchInProgress(m);
  const ended = isMatchComplete(m);
  const unavailable = !m.abandoned && ["cancelled", "postponed"].includes(m.status);
  const started = live || ended;
  const statsAvailable = statsAvailableForMatch(m, availabilityNow);
  const hasLineups = Object.values(d?.lineups || {}).some((lineup) => lineup.starters?.length || lineup.substitutes?.length);
  const availableTabs = (started ? TABS_LIVE : TABS_PRE)
    .filter((item) => item !== "Table" || matchHasStandings(m))
    .filter((item) => item !== "Stats" || statsAvailable)
    .filter((item) => item !== "H2H" || (m.home && m.away));
  const tabs = availableTabs.filter((item) => item !== "Lineup" || hasLineups);
  if (m.competitionType === "tournament" && m.competitionId && knockoutRound(m.round)) tabs.push("Knockout");
  const defaultTab = started ? "Facts" : "Preview";
  const activeTab = tab && tabs.includes(tab) ? tab : defaultTab;
  const selectTab = (next) => {
    setTab(next);
    const url = new URL(window.location.href);
    url.searchParams.set("tab", next.toLowerCase());
    window.history.replaceState(null, "", url);
    window.requestAnimationFrame(() => {
      const rail = tabStripRef.current;
      const button = rail?.querySelector(`[data-match-tab="${next}"]`);
      if (!button || !rail) return;
      const offset = button.getBoundingClientRect().left - rail.getBoundingClientRect().left;
      if (offset < 0 || offset + button.offsetWidth > rail.clientWidth) {
        rail.scrollTo({ left: rail.scrollLeft + offset - (rail.clientWidth - button.offsetWidth) / 2, behavior: "smooth" });
      }
    });
  };
  const shiftTab = (amount) => {
    const index = tabs.indexOf(activeTab);
    const next = tabs[index + amount];
    if (next) selectTab(next);
  };
  const startTabSwipe = (event) => {
    const touch = event.touches[0];
    tabSwipeRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };
  const finishTabSwipe = (event) => {
    const start = tabSwipeRef.current;
    const touch = event.changedTouches[0];
    tabSwipeRef.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    shiftTab(dx < 0 ? 1 : -1);
  };
  const hs = m.hs != null ? m.hs : 0, as = m.as != null ? m.as : 0;
  const announcedStoppage = announcedStoppageMinutes(m);
  const homeScorers = scorerSummary(d?.events, "home", d?.lineups?.[m.home]);
  const awayScorers = scorerSummary(d?.events, "away", d?.lineups?.[m.away]);
  const hasScorerSummary = homeScorers.length > 0 || awayScorers.length > 0;
  const countdownLabel = m.status === "scheduled" ? matchCountdownLabel(m.date) : "";

  return (
    <div className="touchline-public-shell tl-match-page" style={{ background: t.bg, maxWidth: 480, margin: "0 auto", minHeight: "100vh", paddingBottom: 74 }}>
      {loadError && <div role="status" className="tl-refresh-notice" style={{ color: t.dim, background: t.card }}>{loadError} <button type="button" style={{ color: t.accent }} onClick={() => load(true)}>Retry</button></div>}
      <div className="match-centre-header" style={{ background: t.bg }}>
        <div className="match-centre-toolbar flex items-center justify-between px-4" style={{ height: 54 }}>
          <button aria-label="Return to matches" onClick={goBack} className="flex items-center justify-center rounded-full" style={{ width: 44, height: 44, background: t.pill, border: `1px solid ${t.pillBorder}` }}>
            <ChevronLeft size={23} color={t.text} />
          </button>
          <div className="flex items-center rounded-full" style={{ height: 44, background: t.pill, border: `1px solid ${t.pillBorder}` }}>
            <button aria-label="Share match" onClick={shareMatch} className="flex items-center justify-center" style={{ width: 44, height: 44 }}>
              <Share2 size={19} color={t.text} />
            </button>
            <FollowButton type="match" id={m.id} name={`${h.name} vs ${a.name}`} iconOnly className="h-10 w-10" />
            <MatchNotificationButton key={m.id} matchId={m.id} status={publicMatchStatus(m) === "pen_complete" ? "ft" : publicMatchStatus(m)} color={t.text} />
          </div>
        </div>

        <div className="match-centre-identity grid items-start px-3 pb-3" style={{ gridTemplateColumns: "minmax(0, 1fr) minmax(90px, 30%) minmax(0, 1fr)", minHeight: 112, alignItems: "center" }}>
          <MatchHeaderTeam id={m.home} team={h} color={homeKitColor} t={t} eliminated={Boolean(loser && loser === m.home)} />
          <div className="flex flex-col items-center min-w-0">
            {m.status === "scheduled"
              ? <span className="match-centre-score" style={{ color: t.text, fontSize: "clamp(25px, 7vw, 32px)", fontWeight: 700, letterSpacing: -0.5, whiteSpace: "nowrap" }}>{m.time || "TBD"}</span>
              : unavailable
                ? <span className="match-centre-score" style={{ color: t.text, fontSize: 12, fontWeight: 700, textTransform: "uppercase", overflowWrap: "anywhere" }}>{m.status}</span>
              : <span className="match-centre-score flex items-center gap-1.5" style={{ color: t.text, fontSize: "clamp(27px, 7vw, 36px)", fontWeight: 700, letterSpacing: -0.5, whiteSpace: "nowrap" }}>{hs} <span style={{ color: t.dim }}>-</span> {as}</span>}
            {countdownLabel && <span style={{ color: t.dim, fontSize: "var(--type-body)", fontWeight: 650, marginTop: 4 }}>{countdownLabel}</span>}
            {m.status === "ht" && <span style={{ color: t.dim, fontSize: "var(--type-body)", fontWeight: 700, marginTop: 4 }}>Half time</span>}
            {m.status === "et_ht" && <span style={{ color: t.dim, fontSize: "var(--type-body)", fontWeight: 700, marginTop: 4 }}>Extra-time break</span>}
            {(m.status === "live" || m.status === "et_live") && <LiveMatchClock match={m} theme={t} announcedStoppage={announcedStoppage} />}
            {m.abandoned && <span className="mt-1 text-sm font-bold" style={{ color: t.dim }}>Abandoned</span>}
            {(penalties || ended) && <span aria-live="polite" style={{ color: penalties?.phase === "live" ? t.green : t.dim, fontSize: "var(--type-body)", fontWeight: 700, marginTop: 4, textAlign: "center", lineHeight: 1.3 }}>{penalties?.message.replace(" · ", ": ") || (m.status === "awarded" ? "Awarded result" : "Full time")}</span>}
          </div>
          <MatchHeaderTeam id={m.away} team={a} color={awayKitColor} t={t} eliminated={Boolean(loser && loser === m.away)} />
        </div>

        {hasScorerSummary && (
          <div className="match-centre-identity grid px-8 pb-3" style={{ gridTemplateColumns: "minmax(0, 1fr) 18px minmax(0, 1fr)", columnGap: 7, alignItems: "start" }}>
            <div style={{ color: t.dim, fontSize: "var(--type-label)", lineHeight: 1.4, textAlign: "right", minWidth: 0 }}>
              {homeScorers.map((scorer) => <div key={scorer}>{scorer}</div>)}
            </div>
            <span className="inline-flex justify-center" style={{ paddingTop: 1 }}><MonoFootball size={13} color={t.text} /></span>
            <div style={{ color: t.dim, fontSize: "var(--type-label)", lineHeight: 1.4, textAlign: "left", minWidth: 0 }}>
              {awayScorers.map((scorer) => <div key={scorer}>{scorer}</div>)}
            </div>
          </div>
        )}

        <div ref={tabStripRef} className="match-centre-tabs flex items-center gap-5 px-3 overflow-x-auto no-scrollbar" style={{ height: 44 }}>
          {tabs.map((tb) => {
            const on = tb === activeTab;
            return (
              <button data-match-tab={tb} key={tb} onClick={() => selectTab(tb)} className={`match-centre-tab shrink-0 relative h-full${on ? " is-active" : ""}`} style={{ color: on ? t.text : t.tab, fontSize: "var(--type-body)", fontWeight: on ? 700 : 550 }}>
                {tb}{on && <span className="absolute left-0 right-0" style={{ bottom: 0, height: 3, background: t.accent, borderRadius: 4 }} />}
              </button>
            );
          })}
        </div>
      </div>

      {tabs.includes("Knockout") && <MatchKnockout key={`${m.competitionId}:${m.editionId || "legacy"}`}
        competitionId={m.competitionId} editionId={m.editionId} t={t} visible={activeTab === "Knockout"} />}
      {activeTab !== "Knockout" && (
      <div className={activeTab === "Lineup" ? lineupStyles.content : "touchline-public-content"} onTouchStart={startTabSwipe} onTouchEnd={finishTabSwipe} style={{ minHeight: "calc(100vh - 220px)", touchAction: "pan-y" }}>
      {/* content */}
      {(activeTab === "Preview" || activeTab === "Facts") && <FactsPreview t={t} m={m} d={d} h={h} a={a} />}
      {activeTab === "Commentary" && <Commentary t={t} m={m} d={d} h={h} a={a} />}
      {activeTab === "Lineup" && <LineupTab t={t} m={m} h={h} a={a} lineups={d?.lineups || {}} events={d?.events || []} homeColor={homeKitColor} awayColor={awayKitColor} />}
      {activeTab === "Stats" && <StatsTab t={t} stats={d?.stats} homeColor={homeKitColor} awayColor={awayKitColor} />}
      {activeTab === "Table" && <TableTab key={m.id} t={t} m={m} rows={d?.table || []} />}
      {activeTab === "H2H" && <H2H t={t} h={h} a={a} homeId={m.home} awayId={m.away} meetings={d?.h2h || []} />}
      </div>
      )}

      <BottomNav t={t} active="Matches" />
    </div>
  );
}

function MatchKnockout({ competitionId, editionId, t, visible }) {
  const [state, setState] = useState(() => peekTournamentBracket(competitionId));
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let active = true;
    let request = 0;
    let timer;
    const load = async (force = false) => {
      const current = ++request;
      try {
        const result = await withDeadline(getTournamentBracket(competitionId, { force }));
        if (active && current === request) {
          if (result) setState(result);
          setError(!result);
        }
      } catch {
        if (active && current === request) setError(true);
      }
    };
    // Mounted with the match page, not on tab selection. A cached bracket is
    // visible immediately while the refresh runs independently of tab changes.
    load(attempt > 0 || Boolean(peekTournamentBracket(competitionId)));
    let subscribedOnce = false;
    const refresh = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => load(true), 160);
    };
    const channel = supabase?.channel(`match-knockout-${competitionId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "matches", filter: `competition_id=eq.${competitionId}` }, refresh)
      .subscribe((status) => {
        if (status === "SUBSCRIBED") {
          if (subscribedOnce) refresh();
          subscribedOnce = true;
        }
      });
    const stopRefresh = supabase ? watchPublicRefresh(refresh, { interval: 45000 }) : () => {};
    return () => {
      stopRefresh();
      active = false;
      window.clearTimeout(timer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [competitionId, attempt]);

  const season = state?.seasons?.find((item) => (item.id || null) === (editionId || null));
  if (!visible) return null;
  return <section className="mx-auto min-w-0 max-w-[100rem] px-3 py-4" aria-label="Match knockout">
    {season && <TournamentKnockout season={season} competition={state.competition} teams={state.teams} t={t} />}
    {(!season || error) && <div className="rounded-2xl p-4" role="status" style={{ background: t.card, color: t.dim }}>
      {error ? <>
        <p>The knockout bracket could not be refreshed.</p>
        <button type="button" className="mt-2 font-bold underline" onClick={() => { setError(false); setAttempt((value) => value + 1); }}>Try again</button>
      </> : state ? "No knockout bracket is available for this edition." : "Loading knockout bracket..."}
    </div>}
  </section>;
}

function MatchHeaderTeam({ id, team, color, t, eliminated }) {
  const content = <>
    <Crest color={color} logo={team.logoUrl} label={team.name} size={48} ring={t.divider} />
    <span className="match-centre-team-name mt-2 text-center" style={{ color: eliminated ? t.dim : t.text, textDecoration: eliminated ? "line-through" : undefined, fontSize: "var(--type-body)", fontWeight: 600, lineHeight: 1.3, maxWidth: 140 }}>{team.name}</span>
  </>;
  const className = "flex min-w-0 flex-col items-center";
  return id ? <Link aria-label={team.name} href={`/team/${id}`} className={className}>{content}</Link>
    : <div className={className}>{content}</div>;
}

function MatchPageShell({ t, onBack, error, onRetry }) {
  return (
    <div className="touchline-public-shell" style={{ background: t.bg, maxWidth: 480, margin: "0 auto", minHeight: "100vh", paddingBottom: 74 }}>
      <div className="flex items-center justify-between px-3" style={{ height: 48 }}>
        <button onClick={onBack} aria-label="Return to matches" className="flex items-center justify-center rounded-full" style={{ width: 38, height: 38, background: t.pill }}>
          <ChevronLeft size={22} color={t.text} />
        </button>
        <div className="rounded-full" style={{ width: 82, height: 38, background: t.pill }} />
      </div>
      <div className="grid items-center px-8" style={{ height: 104, gridTemplateColumns: "1fr 90px 1fr" }}>
        <div className="rounded-full mx-auto" style={{ width: 44, height: 44, background: t.card }} />
        <div className="rounded-lg mx-auto" style={{ width: 54, height: 24, background: t.card }} />
        <div className="rounded-full mx-auto" style={{ width: 44, height: 44, background: t.card }} />
      </div>
      <div style={{ height: 46 }} />
      {error && (
        <div className="mx-3 mt-4 rounded-2xl" style={{ padding: 18, background: t.card, color: t.text }}>
          <div style={{ fontSize: "var(--type-emphasis)", fontWeight: 700 }}>{error}</div>
          <button onClick={onRetry} style={{ marginTop: 12, padding: "8px 14px", borderRadius: 9, background: t.accent, color: contrastInk(t.accent), fontSize: "var(--type-body)", fontWeight: 800 }}>Try again</button>
        </div>
      )}
      <BottomNav t={t} active="Matches" />
    </div>
  );
}

function Card({ t, children, style }) { return <div className="mx-2 my-2 overflow-hidden" style={{ background: t.card, borderRadius: 12, border: `1px solid ${t.divider}`, ...style }}>{children}</div>; }
function Empty({ t, title, note }) {
  return <Card t={t} style={{ padding: "40px 16px" }}>
    <div className="text-center">
      <div style={{ color: t.text, fontSize: "var(--type-emphasis)", fontWeight: 700, marginBottom: 4 }}>{title}</div>
      <div style={{ color: t.dim, fontSize: "var(--type-body)" }}>{note}</div>
    </div>
  </Card>;
}

function StatsTab({ t, stats, homeColor, awayColor }) {
  const s = { ...EMPTY_MATCH_STATS, ...(stats || {}) };
  const homeTextColor = readableTextColor(homeColor);
  const awayTextColor = readableTextColor(awayColor);
  const rows = [
    ["Total shots", s.home_total_shots, s.away_total_shots],
    ["Shots on target", s.home_shots_on_target, s.away_shots_on_target],
    ["Corners", s.home_corners, s.away_corners],
    ["Fouls", s.home_fouls, s.away_fouls],
    ["Offsides", s.home_offsides, s.away_offsides],
    ["Yellow cards", s.home_yellow_cards, s.away_yellow_cards],
    ["Red cards", s.home_red_cards, s.away_red_cards],
  ];
  return (
    <Card t={t} style={{ padding: "18px 16px 16px" }}>
      <div className="text-center" style={{ color: t.text, fontSize: "var(--type-body)", marginBottom: 8 }}>Ball possession</div>
      <div className="flex overflow-hidden" style={{ height: 30, borderRadius: 8, marginBottom: 14 }}>
        <div className="flex items-center px-3" style={{ width: `${s.home_possession}%`, background: homeColor, color: homeTextColor, fontSize: "var(--type-emphasis)", fontWeight: 700 }}>{s.home_possession}%</div>
        <div className="flex items-center justify-end px-3" style={{ width: `${s.away_possession}%`, background: awayColor, color: awayTextColor, fontSize: "var(--type-emphasis)", fontWeight: 700 }}>{s.away_possession}%</div>
      </div>
      {rows.map(([label, home, away]) => {
        const total = Math.max(0, Number(home) || 0) + Math.max(0, Number(away) || 0);
        return (
          <div key={label} className="tl-match-stat-row">
            <div className="grid items-center" style={{ gridTemplateColumns: "42px 1fr 42px" }}>
              <strong style={{ color: t.text, textAlign: "left" }}>{home}</strong>
              <span className="text-center" style={{ color: t.dim }}>{label}</span>
              <strong style={{ color: t.text, textAlign: "right" }}>{away}</strong>
            </div>
            <div className="tl-match-stat-tracks" aria-hidden="true">
              <span style={{ background: t.track }}><i style={{ background: homeColor, width: `${total ? Math.max(0, Number(home) || 0) / total * 100 : 0}%` }} /></span>
              <span style={{ background: t.track }}><i style={{ background: awayColor, width: `${total ? Math.max(0, Number(away) || 0) / total * 100 : 0}%` }} /></span>
            </div>
          </div>
        );
      })}
    </Card>
  );
}

function LineupTab({ t, m, h, a, lineups, events, homeColor, awayColor }) {
  const homeLineup = lineups[m.home] || { formation: null, starters: [], substitutes: [] };
  const awayLineup = lineups[m.away] || { formation: null, starters: [], substitutes: [] };
  const homeAnnotations = lineupEventAnnotations(events, homeLineup, "home");
  const awayAnnotations = lineupEventAnnotations(events, awayLineup, "away");
  const hasStarters = homeLineup.starters.length || awayLineup.starters.length;
  const hasSubstitutes = homeLineup.substitutes.length || awayLineup.substitutes.length;
  if (!hasStarters && !hasSubstitutes) return null;
  return (
    <div style={{ paddingTop: 8 }}>
      {hasStarters && (!homeLineup.starters.length || !awayLineup.starters.length) && (
        <Card t={t} style={{ marginInline: 0, padding: "10px 12px", color: t.dim, fontSize: "var(--type-caption)" }}>
          Starting lineup not yet available for {!homeLineup.starters.length ? h.name : a.name}.
        </Card>
      )}
      {hasStarters ? (
        <div className={lineupStyles.board}>
          <LineupTeamHeading team={h} formation={homeLineup.formation} color={homeColor} side="home" />
          <div className={lineupStyles.field}>
            <div className={lineupStyles.markings}><PublicPitchMarkings line="rgba(255, 255, 255, .24)" /></div>
            {homeLineup.starters.map((player, fallbackIndex) => (
              <TacticalLineupPlayer
                key={`home-${player.id}`}
                player={player}
                fallbackIndex={fallbackIndex}
                formation={homeLineup.formation}
                isCaptain={player.id === homeLineup.displayCaptainId}
                side="home"
                events={events}
                annotation={homeAnnotations.get(player.id)}
              />
            ))}
            {awayLineup.starters.map((player, fallbackIndex) => (
              <TacticalLineupPlayer
                key={`away-${player.id}`}
                player={player}
                fallbackIndex={fallbackIndex}
                formation={awayLineup.formation}
                isCaptain={player.id === awayLineup.displayCaptainId}
                side="away"
                events={events}
                annotation={awayAnnotations.get(player.id)}
              />
            ))}
          </div>
          <LineupTeamHeading team={a} formation={awayLineup.formation} color={awayColor} side="away" />
        </div>
      ) : null}

      {(h.coach?.name || a.coach?.name) && <Card t={t}>
        <h2 className="px-4 pt-4 font-bold">Coach</h2>
        <div className="grid grid-cols-2 gap-3 p-4">
          {[h.coach, a.coach].map((coach, index) => <div key={index} className="flex min-w-0 flex-col items-center gap-1 text-center text-sm">
            {coach?.name ? <><LineupAvatar photoUrl={coach.photoUrl} /><strong>{coach.name}</strong></> : <span style={{ color: t.dim }}>TBD</span>}
          </div>)}
        </div>
      </Card>}
      {hasSubstitutes ? (
        <Card t={t} style={{ overflow: "hidden", borderRadius: 13 }}>
          <div className="px-3 py-2.5" style={{ color: t.text, fontSize: "var(--type-label)", fontWeight: 800, background: t.groupHead, borderBottom: `1px solid ${t.divider}` }}>Bench</div>
          <div className="grid grid-cols-2" style={{ minWidth: 0 }}>
            <div style={{ minWidth: 0 }}>
              <SubstituteTeamHeading team={h} color={homeColor} t={t} />
              <SubstituteList players={homeLineup.substitutes} captainId={homeLineup.displayCaptainId} side="home" events={events} annotations={homeAnnotations} t={t} />
            </div>
            <div style={{ minWidth: 0 }}>
              <SubstituteTeamHeading team={a} color={awayColor} t={t} away />
              <SubstituteList players={awayLineup.substitutes} captainId={awayLineup.displayCaptainId} side="away" events={events} annotations={awayAnnotations} t={t} />
            </div>
          </div>
        </Card>
      ) : null}
    </div>
  );
}

function LineupTeamHeading({ team, formation, color, side }) {
  const away = side === "away";
  return (
    <div className={`flex items-center gap-2.5 px-4 ${away ? `${lineupStyles.awayHeading} flex-row-reverse text-right` : lineupStyles.homeHeading}`} style={{ minHeight: 42 }}>
      <Crest color={color} logo={team.logoUrl} label={team.name} size={24} ring="rgba(255,255,255,.22)" />
      <strong className="truncate" style={{ color: "#FFFFFF", fontSize: "var(--type-body)", fontWeight: 650 }}>{team.name}</strong>
      <span style={{ color: "rgba(255,255,255,.72)", fontSize: "var(--type-label)", fontWeight: 650 }}>{formation || ""}</span>
    </div>
  );
}

function PublicPitchMarkings({ line }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 360 720" preserveAspectRatio="none" fill="none" stroke={line} strokeWidth="1.5">
      <rect x="8" y="8" width="344" height="704" rx="1" />
      <path d="M8 360H352 M94 8V112H266V8 M139 8V49H221V8 M94 712V608H266V712 M139 712V671H221V712" />
      <path d="M144 112A47 47 0 0 0 216 112 M144 608A47 47 0 0 1 216 608" />
      <g fill={line} stroke="none">
        <circle cx="180" cy="360" r="2.5" />
        <circle cx="180" cy="80" r="2.5" />
        <circle cx="180" cy="640" r="2.5" />
      </g>
    </svg>
  );
}

function lineupHalfPosition(slotY) {
  const anchors = [
    { y: 92, position: 4.5 },
    { y: 70, position: 15.5 },
    { y: 48, position: 25 },
    { y: 30, position: 34.5 },
    { y: 10, position: 44.5 },
  ];
  const y = Math.max(10, Math.min(92, Number(slotY)));
  for (let index = 0; index < anchors.length - 1; index += 1) {
    const upper = anchors[index];
    const lower = anchors[index + 1];
    if (y <= upper.y && y >= lower.y) {
      const progress = (upper.y - y) / (upper.y - lower.y);
      return upper.position + progress * (lower.position - upper.position);
    }
  }
  return y >= anchors[0].y ? anchors[0].position : anchors.at(-1).position;
}

function TacticalLineupPlayer({ player, fallbackIndex, formation, side, events, isCaptain, annotation }) {
  const slots = getFormationSlots(formation || DEFAULT_FORMATION);
  const slotIndex = Number.isInteger(player.slotIndex) ? player.slotIndex : fallbackIndex;
  const slot = slots[slotIndex] || slots[fallbackIndex] || slots[0];
  const naturalLeft = Math.max(9, Math.min(91, slot.x));
  const left = side === "away" ? 100 - naturalLeft : naturalLeft;
  const halfPosition = lineupHalfPosition(slot.y);
  const top = side === "away" ? 100 - halfPosition : halfPosition;
  return (
    <Link href={`/player/${player.id}`} className={lineupStyles.player} data-top-edge={top < 8 ? "true" : undefined} style={{ "--lineup-across": `${left}%`, "--lineup-depth": `${top}%` }} title={player.displayName || player.name}>
      <span className="inline-flex relative">
        <LineupAvatar photoUrl={player.photoUrl} />
        <LineupEventBadges player={player} side={side} events={events} />
        <LineupCardBadges cards={annotation?.cards} />
        <PitchSubstitutionBadges substitutions={annotation?.substitutions} />
        {isCaptain && <CaptainBadge style={{ position: "absolute", top: -4, left: -5, zIndex: 2 }} />}
      </span>
      <strong className={lineupStyles.playerName}>
        {player.number != null && String(player.number).trim() !== "" && <span className={lineupStyles.shirtNumber}>{player.number}{" "}</span>}{player.displayName || player.name}
      </strong>
    </Link>
  );
}

function LineupAvatar({ photoUrl }) {
  const [failedUrl, setFailedUrl] = useState(null);
  return <span className={lineupStyles.avatar}>
    {photoUrl && photoUrl !== failedUrl ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={photoUrl} width={64} height={64} alt="" onError={() => setFailedUrl(photoUrl)} />
    ) : (
      <svg aria-hidden="true" viewBox="0 0 50 50" width="100%" height="100%">
        <path fill="#d9ddda" d="M25 7c-7 0-12 6-12 13 0 6 3 10 7 13v4c-7 2-12 7-14 13h38c-2-6-7-11-14-13v-4c4-3 7-7 7-13 0-7-5-13-12-13Z" />
      </svg>
    )}
  </span>;
}

function normalizedLineupName(value) {
  return String(value || "").trim().toLocaleLowerCase();
}

function lineupEventCounts(events, player, side) {
  const playerName = normalizedLineupName(player.name);
  return (events || []).reduce((counts, event) => {
    if (event.type !== "goal") return counts;
    const scorerSide = event.goalType === "own_goal"
      ? (event.side === "home" ? "away" : "home")
      : event.side;
    const scorerMatches = event.playerId
      ? event.playerId === player.id
      : scorerSide === side && normalizedLineupName(event.player) === playerName;
    if (scorerMatches && scorerSide === side) {
      if (event.goalType === "own_goal") counts.ownGoals += 1;
      else counts.goals += 1;
    }
    if (event.side === side && normalizedLineupName(event.assist) === playerName) counts.assists += 1;
    return counts;
  }, { goals: 0, ownGoals: 0, assists: 0 });
}

function FootballBoot({ size = 12 }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" width={size} height={size}>
      <path fill="currentColor" d="M5.2 3.2h6.1l1.1 6.1c.2 1 1 1.8 2 2.1l5.1 1.7c1 .3 1.7 1.3 1.7 2.4v2.1H4.8c-1.1 0-2-.9-2-2v-1.8c0-.8.5-1.5 1.2-1.8l2.6-1.1-1.4-7.7Zm2.4 8.5 4.1-1.8-.5-2.2-4.1 1.8.5 2.2Zm4.9 6.9h2.2v2.2h-2.2v-2.2Zm-5 0h2.2v2.2H7.5v-2.2Zm10 0h2.2v2.2h-2.2v-2.2Z" />
    </svg>
  );
}

function LineupEventBadges({ player, side, events, compact = false }) {
  const counts = lineupEventCounts(events, player, side);
  const markers = [
    ...Array.from({ length: counts.assists }, (_, index) => ({ type: "assist", key: `assist-${index}` })),
    ...Array.from({ length: counts.goals }, (_, index) => ({ type: "goal", key: `goal-${index}` })),
    ...Array.from({ length: counts.ownGoals }, (_, index) => ({ type: "own_goal", key: `own-goal-${index}` })),
  ];
  if (!markers.length) return null;
  const markerSize = compact ? 13 : 16;
  return (
    <span className="absolute inline-flex items-center" style={{ right: compact ? -4 : -5, bottom: compact ? -3 : -4, zIndex: 3 }}>
      {markers.map((marker, index) => (
        <span
          key={marker.key}
          className="inline-flex items-center justify-center rounded-full"
          title={marker.type === "assist" ? "Assist" : marker.type === "own_goal" ? "Own goal" : "Goal"}
          style={{
            width: markerSize,
            height: markerSize,
            marginLeft: index ? -3 : 0,
            background: "#FFFFFF",
            border: marker.type === "own_goal" ? "1px solid #F05D66" : "1px solid rgba(0,0,0,.22)",
            color: marker.type === "own_goal" ? "#F05D66" : "#151515",
            boxShadow: "none",
          }}
        >
          {marker.type === "assist"
            ? <FootballBoot size={compact ? 10 : 12} />
            : <MonoFootball size={compact ? 9 : 11} color="currentColor" />}
        </span>
      ))}
    </span>
  );
}

function LineupCardBadges({ cards = [] }) {
  const { yellow, red, secondYellow, label } = lineupCardMarkers(cards);
  if (!yellow && !red) return null;
  return <span className={lineupStyles.cardBadges} role="img" aria-label={label} title={label} data-second-yellow={secondYellow ? "true" : undefined}>
    {yellow && <span className={lineupStyles.yellowCard} aria-hidden="true" />}
    {red && <span className={lineupStyles.redCard} aria-hidden="true" />}
  </span>;
}

function SubstitutionArrow({ direction }) {
  const incoming = direction === "in";
  return <span className={lineupStyles.substitutionArrow} data-direction={direction} aria-hidden="true">
    {incoming ? <ArrowUp size={10} strokeWidth={3} /> : <ArrowDown size={10} strokeWidth={3} />}
  </span>;
}

function PitchSubstitutionBadges({ substitutions = [] }) {
  if (!substitutions.length) return null;
  return <span className={lineupStyles.pitchSubstitutions}>
    {substitutions.map((event, index) => <span key={index} className={lineupStyles.pitchSubstitution} role="img" title={lineupSubstitutionLabel(event)} aria-label={lineupSubstitutionLabel(event)}>
      {event.minute && <span className={lineupStyles.substitutionMinute}>{event.minute}</span>}
      <SubstitutionArrow direction={event.direction} />
    </span>)}
  </span>;
}

function BenchSubstitutionBadges({ substitutions = [], t }) {
  if (!substitutions.length) return null;
  return <span className={lineupStyles.benchSubstitutions}>
    {substitutions.map((event, index) => <span key={index} className={lineupStyles.benchSubstitution} role="img" title={lineupSubstitutionLabel(event)} aria-label={lineupSubstitutionLabel(event)} style={{ color: t.text }}>
      <SubstitutionArrow direction={event.direction} />
      {event.minute && <span>{event.minute}</span>}
    </span>)}
  </span>;
}

function SubstituteTeamHeading({ team, color, t, away = false }) {
  return (
    <div className={`flex items-center gap-2 px-3 ${away ? "flex-row-reverse text-right" : ""}`} style={{ height: 36, background: t.chip, borderBottom: `1px solid ${t.divider}` }}>
      <Crest color={color} logo={team.logoUrl} label={team.name} size={20} ring={t.divider} />
      <span className="truncate" style={{ color: t.text, fontSize: "var(--type-badge)", fontWeight: 700 }}>{team.name}</span>
    </div>
  );
}

function SubstituteList({ players, side, events, t, captainId, annotations }) {
  if (!players.length) return <div className="px-3 py-3" style={{ color: t.dim, fontSize: "var(--type-caption)" }}>No substitutes listed</div>;
  return <div className={lineupStyles.benchList} style={{ "--lineup-divider": t.divider }}>
    {players.map((player) => (
      <Link href={`/player/${player.id}`} key={player.id} className={lineupStyles.benchRow}>
        <span className="relative inline-flex shrink-0">
          <LineupAvatar photoUrl={player.photoUrl} />
          <LineupEventBadges player={player} side={side} events={events} compact />
          <LineupCardBadges cards={annotations?.get(player.id)?.cards} />
          {player.id === captainId && <CaptainBadge style={{ position: "absolute", top: -4, left: -5, zIndex: 2 }} />}
        </span>
        <div className="min-w-0">
          <div className={lineupStyles.benchName} style={{ color: t.text }}>
            {player.number != null && <span style={{ color: t.dim, marginRight: 4, fontVariantNumeric: "tabular-nums" }}>{player.number}</span>}
            {player.displayName || player.name}
          </div>
          <div className={lineupStyles.benchPosition} style={{ color: t.dim }}>{player.position || "Substitute"}</div>
          <BenchSubstitutionBadges substitutions={annotations?.get(player.id)?.substitutions} t={t} />
        </div>
      </Link>
    ))}
  </div>;
}

// ---------- Facts / Preview ----------
function FactsPreview({ t, m, d, h, a }) {
  const sections = matchFactsSections(m);
  const sorted = sections.includes("timeline") && d ? matchFactsTimeline(m, d.events) : [];
  const hasVisibleAction = sorted.length > 0 || sections.includes("shootout");
  return (
    <div style={{ paddingTop: 1 }}>
      {sections.map(section => {
        if (section === "timeline") return sorted.length ? <Timeline key={section} t={t} sorted={sorted} /> : null;
        if (section === "shootout") return <ShootoutFacts key={section} match={m} home={h} away={a} t={t} />;
        return <MatchInformation key={section} t={t} m={m} separated={hasVisibleAction} />;
      })}
    </div>
  );
}

function MatchInformation({ t, m, separated }) {
  const hasVenue = Boolean(m.venueName || m.venueLocation || m.venueCapacity || m.venueSurface || m.weather);
  const stage = matchStageLabel(m);
  const competition = [m.compName || "Match", stage].filter(Boolean).join(" - ");
  const capacity = Number(m.venueCapacity);
  const competitionHref = competitionPagePath({ id: m.competitionId, competitionType: m.competitionType, editionId: m.editionId });
  const cards = (
    <>
      {hasVenue && (
        <Card t={t}>
          <div className="flex items-center justify-between px-3 py-3">
            <div className="flex items-center gap-3 min-w-0">
              <Disc3 size={20} color={t.dim} />
              <div className="min-w-0">
                <div className="truncate" style={{ color: t.text, fontSize: "var(--type-body)", fontWeight: 650 }}>{m.venueName || "Match venue"}</div>
                {m.venueLocation && <div className="truncate" style={{ color: t.dim, fontSize: "var(--type-body)" }}>{m.venueLocation}</div>}
              </div>
            </div>
            <MapPin size={17} color={t.dim} aria-hidden="true" />
          </div>
          {(m.venueCapacity || m.venueSurface) && <div style={{ height: 1, background: t.divider }} />}
          {(m.venueCapacity || m.venueSurface) && (
            <div className="flex items-center gap-8 px-4 py-3">
              {m.venueCapacity && <span style={{ color: t.text, fontSize: "var(--type-emphasis)" }}><b>Capacity</b> <span style={{ color: t.dim }}>{Number.isFinite(capacity) ? capacity.toLocaleString() : m.venueCapacity}</span></span>}
              {m.venueSurface && <span style={{ color: t.text, fontSize: "var(--type-emphasis)" }}><b>Surface</b> <span style={{ color: t.dim }}>{m.venueSurface}</span></span>}
            </div>
          )}
          {m.weather && <div style={{ height: 1, background: t.divider }} />}
          {m.weather && <div className="px-4 py-3" style={{ color: t.text, fontSize: "var(--type-emphasis)" }}><b>Weather</b> <span style={{ color: t.dim }}>{String(m.weather).replace(/\s*·\s*/g, ", ")}</span></div>}
        </Card>
      )}

      <Card t={t}>
        <div className="px-4 py-3 flex items-center gap-3"><Calendar size={17} color={t.dim} /><span style={{ color: t.text, fontSize: "var(--type-emphasis)", fontWeight: 650 }}>{matchDateLabel(m.date, m.time)}</span></div>
        <div style={{ height: 1, background: t.divider }} />
        <div className="px-4 py-3 flex items-center gap-3"><>{competitionHref ? <CompetitionLink competitionId={m.competitionId} href={competitionHref} className="tl-match-competition-link" style={{ color: t.text }}>{competition}<span aria-hidden="true">›</span></CompetitionLink> : <span style={{ color: t.text, fontSize: "var(--type-body)" }}>{competition}</span>}</></div>
        {m.refereeName && <div style={{ height: 1, background: t.divider }} />}
        {m.refereeName && <div className="px-4 py-3 flex items-center gap-3"><Disc3 size={17} color={t.dim} /><span style={{ color: t.text, fontSize: "var(--type-emphasis)" }}>Referee <b>{m.refereeName}</b></span></div>}
      </Card>

    </>
  );
  // Each card already has an 8px vertical margin. Add a visual break
  // only when the action section exists; scheduled previews stay unchanged.
  return separated ? <div style={{ display: "flow-root", paddingTop: 16 }}>{cards}</div> : cards;
}

function Timeline({ t, sorted }) {
  if (!sorted.length) return null;
  return (
    <Card t={t} style={{ paddingTop: 10, paddingBottom: 10 }}>
      <div className="px-3">{sorted.map((e, i) => <Ev key={e.id ?? `${e.type}-${e.m}-${i}`} e={e} t={t} />)}</div>
    </Card>
  );
}
function RunScore({ score, scored, t }) {
  const [x, y] = String(score || "0 - 0").split(" - ");
  return <span className="tl-match-event-score" style={{ color: t.dim, fontSize: "var(--type-body)" }}>(<span style={{ color: scored === "home" ? t.green : t.dim, fontWeight: 700 }}>{x}</span> - <span style={{ color: scored === "away" ? t.green : t.dim, fontWeight: 700 }}>{y}</span>)</span>;
}

function GoalEvent({ e, t }) {
  const knownScorer = hasKnownScorer(e.player);
  const knownAssist = hasKnownScorer(e.assist);
  const typeName = goalTypeName(e.goalType);
  const primaryText = knownScorer ? `${e.player}${goalTypeSuffix(e.goalType)}` : typeName;
  const align = e.side === "home" ? "left" : "right";
  const justify = e.side === "home" ? "flex-start" : "flex-end";
  const content = (
    <div style={{ minWidth: 0, textAlign: align }}>
      <div className="tl-match-event-goal" style={{ justifyContent: justify }}>
        {primaryText && <span className="tl-match-event-name" style={{ color: t.text, fontSize: "var(--type-body)", fontWeight: 700 }}>{primaryText}</span>}
        <RunScore score={e.score} scored={e.scored} t={t} />
      </div>
      {knownAssist && <div style={{ color: t.dim, fontSize: "var(--type-caption)", lineHeight: 1.25, marginTop: 3 }}>Assist by {e.assist}</div>}
    </div>
  );
  const ball = <MonoFootball size={15} color={t.text} />;
  return <MatchEventRow side={e.side} minute={e.min} icon={ball} t={t}>{content}</MatchEventRow>;
}

function EventMinute({ value, t, align = "left" }) {
  const { base, added } = eventMinuteParts(value);
  return <span className="tl-match-event-minute" style={{ color: t.text, textAlign: align }}>
    <span>{base}</span>
    {added && <span className="tl-match-event-added" style={{ color: t.dim }}>{added}</span>}
  </span>;
}

function MatchEventRow({ side, minute, icon, t, children }) {
  const away = side !== "home";
  const label = <EventMinute value={minute} t={t} align={away ? "right" : "left"} />;
  const symbol = <span className="tl-match-event-icon">{icon}</span>;
  const content = <div className="tl-match-event-content">{children}</div>;
  return <div className={`tl-match-event-row${away ? " is-away" : ""}`}>
    {away ? <>{content}{symbol}{label}</> : <>{label}{symbol}{content}</>}
  </div>;
}

function Ev({ e, t }) {
  if (e.type === "half" || e.type === "full") {
    return <div className="tl-match-event-milestone flex items-center gap-3">
      <div className="flex-1" style={{ height: 1, background: t.divider }} />
      <div className="flex items-center gap-2">
        <span className="inline-flex items-center justify-center rounded-full" style={{ width: 26, height: 26, border: `1.5px solid ${t.faint}`, color: t.dim, fontSize: "var(--type-badge)", fontWeight: 800 }} title={e.label === "NT" ? "End of normal time" : e.label === "AET" ? "End of extra time" : undefined}>{e.label}</span>
        <span style={{ color: t.dim, fontSize: "var(--type-body)", fontWeight: 700 }}>{e.score}</span>
      </div>
      <div className="flex-1" style={{ height: 1, background: t.divider }} />
    </div>;
  }
  if (e.type === "goal") return <GoalEvent e={e} t={t} />;
  const secondYellow = e.type === "red" && e.cardType === "second_yellow";
  const icon = secondYellow ? <span role="img" aria-label="Second yellow, sent off" title="Second yellow, sent off" className="inline-block relative" style={{ width: 17, height: 18 }}>
        <span className="rounded-sm" style={{ position: "absolute", left: 0, bottom: 0, width: 11, height: 15, background: t.yellow }} />
        <span className="rounded-sm" style={{ position: "absolute", right: 0, top: 0, width: 11, height: 15, background: t.red }} />
      </span>
    : e.type === "yellow" ? <span className="rounded-sm" style={{ width: 11, height: 15, background: t.yellow, display: "inline-block" }} />
    : e.type === "red" ? <span className="rounded-sm" style={{ width: 11, height: 15, background: t.red, display: "inline-block" }} />
    : e.type === "miss" ? <span className="inline-flex items-center justify-center" style={{ position: "relative", width: 18, height: 18 }}><MonoFootball size={15} color={t.text} /><span className="inline-flex items-center justify-center rounded-full" style={{ position: "absolute", right: -4, bottom: -3, width: 10, height: 10, background: t.red }}><X size={8} color={contrastInk(t.red)} strokeWidth={4} /></span></span>
    : <span className="inline-flex flex-col items-center" style={{ gap: 2 }}>
        <span className="inline-flex items-center justify-center rounded-full" style={{ width: 15, height: 15, background: t.green }}><ArrowUp size={10} color={contrastInk(t.green)} strokeWidth={3} /></span>
        <span className="inline-flex items-center justify-center rounded-full" style={{ width: 15, height: 15, background: t.red }}><ArrowDown size={10} color={contrastInk(t.red)} strokeWidth={3} /></span>
      </span>;
  const body = (align) => {
    if (e.type === "sub") {
      const playerOn = hasKnownScorer(e.player) ? e.player : null;
      const playerOff = hasKnownScorer(e.assist) ? e.assist : null;
      return <div style={{ textAlign: align }}>
        {playerOn && <div style={{ color: t.green, fontSize: "var(--type-emphasis)", fontWeight: 600 }}>{playerOn}</div>}
        {playerOff && <div style={{ color: t.red, fontSize: "var(--type-emphasis)", fontWeight: 600 }}>{playerOff}</div>}
      </div>;
    }
    if (e.type === "miss") {
      return <div style={{ textAlign: align }}>
        <div style={{ color: t.text, fontSize: "var(--type-emphasis)", fontWeight: 600 }}>{hasKnownScorer(e.player) ? e.player : "Missed penalty"}</div>
        {hasKnownScorer(e.player) && <div style={{ color: t.dim, fontSize: "var(--type-caption)", lineHeight: 1.25, marginTop: 2 }}>Missed penalty</div>}
      </div>;
    }
    const cardRecipient = hasKnownScorer(e.player) ? e.player : e.recipientType === "team_official" ? "Team official" : null;
    const cardReason = secondYellow ? null : CARD_REASON_PHRASES[e.cardReason];
    return cardRecipient || cardReason ? <div style={{ textAlign: align }}>
      {cardRecipient && <div style={{ color: t.text, fontSize: "var(--type-emphasis)", fontWeight: 600 }}>{cardRecipient}</div>}
      {cardReason && <div style={{ color: t.dim, fontSize: "var(--type-caption)", lineHeight: 1.25, marginTop: cardRecipient ? 2 : 0 }}>{cardReason}</div>}
    </div> : null;
  };
  return <MatchEventRow side={e.side} minute={e.min} icon={icon} t={t}>{body(e.side === "home" ? "left" : "right")}</MatchEventRow>;
}

// ---------- Commentary (from events) ----------
function rawEventSeconds(event) {
  const elapsed = event.elapsedSeconds == null ? Number.NaN : Number(event.elapsedSeconds);
  if (Number.isFinite(elapsed)) return elapsed;
  const minute = Number(event.displayMinute ?? event.m ?? 0);
  return Number.isFinite(minute) ? minute * 60 : 0;
}

function eventSortSeconds(event, match) {
  const duration = Number(match?.matchDurationMinutes || 90);
  const displayedMinute = Number(event.displayMinute ?? event.m ?? 0);
  const period = Number(event.period || (displayedMinute > duration / 2 ? 2 : 1));
  return period * 100000 + rawEventSeconds(event);
}

function fotMobMinuteLabel(value) {
  const label = String(value || "").trim();
  const addedTime = label.match(/^(\d+)\+(\d+)'?$/);
  return addedTime ? `${addedTime[1]}'+${addedTime[2]}` : label;
}

function eventMinuteParts(value) {
  const label = fotMobMinuteLabel(value);
  const addedTime = label.match(/^(\d+)['’′]?\s*\+\s*(\d+)['’′]?$/);
  return addedTime
    ? { base: `${addedTime[1]}'`, added: `+${addedTime[2]}` }
    : { base: label, added: "" };
}

function finalWhistleMinute(match) {
  const duration = Number(match.matchDurationMinutes || 90);
  const extraTime = Number(match.extraTimeMinutes || 30);
  const period = Number(match.current_period || 2);
  const extraTimePlayed = period >= 3;
  const endMinute = extraTimePlayed ? duration + extraTime : duration;
  const announced = extraTimePlayed
    ? Number(match.extra_time_second_half_stoppage_minutes || 0)
    : Number(match.second_half_stoppage_minutes || 0);
  const elapsedSeconds = Number(match.clock_elapsed_seconds || 0);
  const elapsedMinute = elapsedSeconds > 0 ? Math.ceil(elapsedSeconds / 60) : endMinute;
  const added = Math.max(0, announced, elapsedMinute - endMinute);
  return added > 0 ? `${endMinute}'+${added}` : `${endMinute}'`;
}

function commentaryVariant(event) {
  const match = String(event.commentaryVariantKey || "").match(/_(\d+)$/);
  return Math.max(0, Number(match?.[1] || 1) - 1);
}

function selectedDescription(event, descriptions) {
  return descriptions[commentaryVariant(event) % descriptions.length];
}

function goalCommentary(event, home, away) {
  const [homeScore = "0", awayScore = "0"] = (event.score || "0 - 0").split(" - ").map((score) => score.trim());
  const scoringTeam = event.side === "away" ? away : home;
  const scoreline = `${home.name} ${homeScore}-${awayScore} ${away.name}.`;
  const knownScorer = hasKnownScorer(event.player);
  const goalType = event.goalType === "direct_goal" ? "normal_goal" : event.goalType || "normal_goal";
  const heading = goalType === "own_goal" ? "OWN GOAL!" : "GOAL!";
  if (!knownScorer) return `${heading} ${scoreline}`;

  let descriptions;
  if (goalType === "penalty") {
    descriptions = [
      `${event.player} converts the penalty.`,
      `${event.player} scores from the penalty spot.`,
      `${event.player} makes no mistake from the spot.`,
      `The penalty is converted by ${event.player}.`,
    ];
  } else if (goalType === "free_kick") {
    descriptions = [
      `${event.player} scores directly from the free kick.`,
      `${event.player} finds the net from the free kick.`,
      `The free kick is converted by ${event.player}.`,
      `${event.player} turns the free kick into a goal.`,
    ];
  } else if (goalType === "own_goal") {
    descriptions = [
      `${event.player} turns the ball into their own net.`,
      `${event.player} puts through their own goal.`,
      `The goal goes down against ${event.player}.`,
      `${event.player} is credited with the own goal.`,
    ];
  } else if (String(event.commentaryVariantKey || "").startsWith("normal_lead_")) {
    descriptions = [
      `${event.player} puts ${scoringTeam.name} ahead.`,
      `${event.player} gives ${scoringTeam.name} the lead.`,
      `${event.player} moves ${scoringTeam.name} in front.`,
      `${event.player} scores to put ${scoringTeam.name} ahead.`,
    ];
  } else if (String(event.commentaryVariantKey || "").startsWith("normal_equaliser_")) {
    descriptions = [
      `${event.player} brings ${scoringTeam.name} level.`,
      `${event.player} equalises for ${scoringTeam.name}.`,
      `${event.player} restores parity for ${scoringTeam.name}.`,
      `${event.player} scores the equaliser for ${scoringTeam.name}.`,
    ];
  } else if (String(event.commentaryVariantKey || "").startsWith("normal_extend_")) {
    descriptions = [
      `${event.player} extends ${scoringTeam.name}'s lead.`,
      `${event.player} adds another for ${scoringTeam.name}.`,
      `${event.player} increases ${scoringTeam.name}'s advantage.`,
      `${event.player} scores again for ${scoringTeam.name}.`,
    ];
  } else if (String(event.commentaryVariantKey || "").startsWith("normal_pullback_")) {
    descriptions = [
      `${event.player} pulls one back for ${scoringTeam.name}.`,
      `${event.player} reduces the deficit for ${scoringTeam.name}.`,
      `${event.player} gets ${scoringTeam.name} back into the match.`,
      `${event.player} closes the gap for ${scoringTeam.name}.`,
    ];
  } else {
    descriptions = [
      `${event.player} scores for ${scoringTeam.name}.`,
      `${event.player} finds the net.`,
      `The goal belongs to ${event.player}.`,
      `${event.player} gets the goal for ${scoringTeam.name}.`,
    ];
  }

  const assist = goalType === "normal_goal" && hasKnownScorer(event.assist) ? ` Assisted by ${event.assist}.` : "";
  return `${heading} ${scoreline} ${selectedDescription(event, descriptions)}${assist}`;
}

const CARD_REASON_PHRASES = {
  foul: "a foul",
  reckless_challenge: "a reckless challenge",
  dissent: "dissent",
  time_wasting: "time-wasting",
  simulation: "simulation",
  persistent_fouling: "persistent fouling",
  handball: "handball",
  stopping_promising_attack: "stopping a promising attack",
  delaying_restart: "delaying the restart",
  excessive_celebration: "excessive celebration",
  violent_conduct: "violent conduct",
  serious_foul_play: "serious foul play",
  denial_obvious_goal_scoring_opportunity: "denying an obvious goal-scoring opportunity",
  spitting_or_biting: "spitting or biting",
  offensive_insulting_abusive_language: "offensive, insulting or abusive language or actions",
};

function cardCommentary(event, team) {
  const playerKnown = hasKnownScorer(event.player);
  const subject = event.recipientType === "team_official"
    ? `A ${team.name} official`
    : playerKnown ? `${event.player} (${team.name})`
    : `A ${team.name} player`;
  const reason = CARD_REASON_PHRASES[event.cardReason];

  if (event.type === "yellow") {
    const descriptions = reason ? [
      `${subject} is booked for ${reason}.`,
      `${subject} goes into the referee's book for ${reason}.`,
      `${subject} is shown a yellow card for ${reason}.`,
      `${subject} receives a booking for ${reason}.`,
    ] : [
      `${subject} is booked.`,
      `${subject} goes into the referee's book.`,
      `${subject} is shown a yellow card.`,
      `A booking for ${subject}.`,
    ];
    return `YELLOW CARD! ${selectedDescription(event, descriptions)}`;
  }

  if (event.cardType === "second_yellow") {
    const descriptions = [
      `${subject} is sent off after a second booking.`,
      `${subject} receives another booking and is sent off.`,
      `${subject} is dismissed after receiving a second yellow.`,
      `A second yellow card ends the match for ${subject}.`,
    ];
    return `RED CARD! ${selectedDescription(event, descriptions)}`;
  }

  const descriptions = reason ? [
    `${subject} is sent off for ${reason}.`,
    `${subject} is dismissed for ${reason}.`,
    `${subject} is shown a straight red for ${reason}.`,
    `${subject} receives a red card for ${reason}.`,
  ] : [
    `${subject} is sent off.`,
    `${subject} is dismissed.`,
    `${subject} is shown a straight red.`,
    `${subject} receives a red card.`,
  ];
  return `RED CARD! ${selectedDescription(event, descriptions)}`;
}

function addedTimeWords(minutes) {
  const words = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten"];
  return words[minutes] || String(minutes);
}

function commentaryMilestones(match, home, away, halfScore, includeHalfTime = true) {
  const duration = Number(match.matchDurationMinutes || 90);
  const extraTime = Number(match.extraTimeMinutes || 30);
  const half = duration / 2;
  const currentPeriod = Number(match.current_period || 1);
  const lines = [{ sort: 100000, m: "1'", text: "First half begins." }];
  const addStoppage = (minutes, endMinute, period) => {
    if (minutes > 0) lines.push({
      sort: period * 100000 + endMinute * 60,
      m: `${endMinute}'`,
      text: `${addedTimeWords(minutes)} minute${minutes === 1 ? "" : "s"} of added time.`,
    });
  };

  addStoppage(Number(match.first_half_stoppage_minutes || 0), half, 1);
  if (includeHalfTime && (match.status === "ht" || currentPeriod >= 2 || match.status === "ft")) {
    lines.push({ sort: 100000 + (half + Number(match.first_half_stoppage_minutes || 0)) * 60 + 1, m: `${half}'`, text: `Half-time: ${home.name} ${halfScore.home}-${halfScore.away} ${away.name}.` });
  }
  if (currentPeriod >= 2) lines.push({ sort: 200000 + half * 60 + 1, m: `${half + 1}'`, text: "Second half begins." });
  addStoppage(Number(match.second_half_stoppage_minutes || 0), duration, 2);
  if (currentPeriod >= 3) lines.push({ sort: 300000 + duration * 60 + 1, m: `${duration + 1}'`, text: "First half of extra time begins." });
  addStoppage(Number(match.extra_time_first_half_stoppage_minutes || 0), duration + extraTime / 2, 3);
  if (currentPeriod >= 4) lines.push({ sort: 400000 + (duration + extraTime / 2) * 60 + 1, m: `${duration + extraTime / 2 + 1}'`, text: "Second half of extra time begins." });
  addStoppage(Number(match.extra_time_second_half_stoppage_minutes || 0), duration + extraTime, 4);
  return lines;
}

function Commentary({ t, m, d, h, a }) {
  if (!d) return <Empty t={t} title="Commentary" note="Commentary is generated from match events as they are recorded." />;
  const firstHalfEvents = d.events.filter((event) => Number(event.period || 1) === 1);
  const halfScore = {
    home: goalsBySide(firstHalfEvents, "home"),
    away: goalsBySide(firstHalfEvents, "away"),
  };
  const eventLines = [...d.events].map((e) => {
    const sort = eventSortSeconds(e, m);
    if (e.type === "half") return { sort, m: e.min || `${Number(m.matchDurationMinutes || 90) / 2}'`, text: `Half-time: ${h.name} ${halfScore.home}-${halfScore.away} ${a.name}.` };
    if (e.type === "goal") return { sort, m: e.min, text: goalCommentary(e, h, a) };
    if (e.type === "yellow" || e.type === "red") {
      const team = e.side === "away" ? a : h;
      return { sort, m: e.min, text: cardCommentary(e, team) };
    }
    if (e.type === "miss") {
      const team = e.side === "away" ? a : h;
      const text = hasKnownScorer(e.player)
        ? `MISSED PENALTY! ${e.player} (${team.name}) fails to convert from the spot.`
        : `MISSED PENALTY! ${team.name} do not convert from the spot.`;
      return { sort, m: e.min, text };
    }
    if (e.type === "sub") {
      const team = e.side === "away" ? a : h;
      const playerOn = hasKnownScorer(e.player) ? e.player : null;
      const playerOff = hasKnownScorer(e.assist) ? e.assist : null;
      const text = playerOn && playerOff ? `SUBSTITUTION! ${team.name}. ${selectedDescription(e, [
        `${playerOn} replaces ${playerOff}.`,
        `${playerOn} comes on for ${playerOff}.`,
        `${playerOff} makes way for ${playerOn}.`,
        `${team.name} bring on ${playerOn} for ${playerOff}.`,
      ])}` : playerOn ? `SUBSTITUTION! ${team.name}. ${playerOn} comes on.`
        : playerOff ? `SUBSTITUTION! ${team.name}. ${playerOff} leaves the field.`
        : `SUBSTITUTION! ${team.name}.`;
      return { sort, m: e.min, text };
    }
    return { sort, m: e.min, text: "" };
  });
  const fullTimeLines = m.status === "ft" ? [{
    sort: 900000001,
    m: finalWhistleMinute(m),
    text: `${shootoutSummary(m) ? "End of playing time" : "Full-time"}: ${h.name} ${m.hs}-${m.as} ${a.name}.`,
  }] : [];
  const shootout = shootoutSummary(m);
  const penaltyLines = shootout ? [{ sort: 900000002, m: "PEN", text: shootout.phase === "complete" ? `Shootout complete. ${h.name} ${shootout.home}-${shootout.away} ${a.name} on penalties.` : shootout.message.replace(" · ", ": ") }] : [];
  const lines = [...penaltyLines, ...eventLines, ...commentaryMilestones(m, h, a, halfScore, !d.events.some((event) => event.type === "half")), ...fullTimeLines]
    .filter((line) => line.text)
    .sort((x, y) => y.sort - x.sort);
  return <div className="px-2 py-1">
    {lines.map((line, index) => (
      <div key={`${line.sort}-${index}`} className="tl-match-commentary-row" style={{ background: t.card, borderColor: t.divider }}>
        {line.m && <div className="tl-match-commentary-minute">{fotMobMinuteLabel(line.m)}</div>}
        <div className="tl-match-commentary-text" style={{ color: t.text, fontSize: "var(--type-body)", lineHeight: 1.5, fontWeight: 450 }}>{line.text}</div>
      </div>
    ))}
  </div>;
}

// ---------- Table ----------
function TableTab({ t, m, rows }) {
  const [view, setView] = useState("full");
  const [scope, setScope] = useState("overall");
  const [qualification, setQualification] = useState(null);
  const { competitionId, competitionType, editionId } = m;
  useEffect(() => {
    if (competitionType !== "tournament" || !competitionId) return;
    let active = true;
    withDeadline(getLeagueCentre(competitionId)).then((state) => {
      const season = state?.seasons?.find((item) => (item.id || null) === (editionId || null));
      if (active && season) setQualification(editionQualification(season));
    }).catch(() => {});
    return () => { active = false; };
  }, [competitionId, competitionType, editionId, rows]);

  if (!rows.length) return <Empty t={t} title="Competition table" note="The table will appear when this competition has fixtures." />;
  const scopedRows = scope === "overall" ? rows : leagueScopedRows(rows, scope);
  const group = Number(m.groupNumber);
  const title = competitionType === "tournament" && group >= 1 && group <= 26 ? `Group ${String.fromCharCode(64 + group)}` : "Team";
  const markerFor = (row, index) => competitionType === "league" && index === 0
    ? { kind: "champion", label: "champion position" }
    : scope === "overall" ? qualificationMarker(qualification?.status.get(row.id)) : null;
  const live = ["live", "ht", "et_live", "et_ht"].includes(m.status);
  return <div className="tl-standings-panel px-2">
    <StandingsControls view={view} onChange={setView} t={t}>
      <select aria-label="Table scope" className="tl-standings-scope" value={scope} onChange={(event) => setScope(event.target.value)} style={{ background: t.pill, borderColor: t.pillBorder, color: t.text }}>
        <option value="overall">Overall</option><option value="home">Home</option><option value="away">Away</option>
      </select>
    </StandingsControls>
    <StandingsCard title={title} rows={scopedRows} view={view} t={t} markerFor={markerFor} highlightIds={[m.home, m.away]} liveHighlight={live} />
    {qualification && scope === "overall" && <>
      <div translate="no" className="tl-standings-legend" style={{ color: t.dim }}><span style={{ background: t.green }} />Qualification to {qualificationDisplayLabel(qualification.roundLabel)}</div>
      {qualification.wanted > 0 && <div translate="no" className="tl-standings-legend" style={{ color: t.dim }}><span data-qualification="secondary" style={{ background: t.yellow }} />Possible qualification to {qualificationDisplayLabel(qualification.roundLabel)}</div>}
    </>}
    {competitionType === "league" && <div className="tl-standings-legend" style={{ color: t.dim }}><span data-qualification="secondary" style={{ background: t.yellow }} />Champion position</div>}
  </div>;
}

// ---------- H2H ----------
function H2H({ t, h, a, homeId, awayId, meetings }) {
  if (!meetings.length) return <Empty t={t} title="Head to head" note="No previous meetings recorded." />;
  const record = meetings.reduce((summary, meeting) => {
    const homeTeamScore = meeting.homeId === homeId ? meeting.homeScore : meeting.awayScore;
    const awayTeamScore = meeting.homeId === awayId ? meeting.homeScore : meeting.awayScore;
    if (homeTeamScore > awayTeamScore) summary.homeWins += 1;
    else if (homeTeamScore < awayTeamScore) summary.awayWins += 1;
    else summary.draws += 1;
    return summary;
  }, { homeWins: 0, draws: 0, awayWins: 0 });
  const total = meetings.length;
  return (
    <div>
      <Card t={t} style={{ overflow: "hidden", padding: "18px 14px 16px" }}>
        <div className="grid grid-cols-3" style={{ gap: 8 }}>
          <H2HCount value={record.homeWins} label="Won" color={h.color} textColor={readableTextColor(h.color)} t={t} />
          <H2HCount value={record.draws} label="Drawn" color={t.drawPill} textColor={contrastInk(t.drawPill)} t={t} />
          <H2HCount value={record.awayWins} label="Won" color={a.color} textColor={readableTextColor(a.color)} t={t} />
        </div>
        <div className="flex overflow-hidden" style={{ height: 5, borderRadius: 99, marginTop: 16, background: t.track }}>
          {record.homeWins > 0 && <span style={{ width: `${record.homeWins / total * 100}%`, background: h.color }} />}
          {record.draws > 0 && <span style={{ width: `${record.draws / total * 100}%`, background: t.drawPill }} />}
          {record.awayWins > 0 && <span style={{ width: `${record.awayWins / total * 100}%`, background: a.color }} />}
        </div>
      </Card>

      <Card t={t} style={{ overflow: "hidden" }}>
        {meetings.map((meeting, index) => {
          const historicalHome = meeting.homeId === homeId ? h : a;
          const historicalAway = meeting.awayId === awayId ? a : h;
          return (
            <Link key={meeting.id} href={`/match/${meeting.id}`} style={{ display: "block", padding: "13px 12px", borderBottom: index === meetings.length - 1 ? "none" : `1px solid ${t.divider}` }}>
              <div className="flex items-center justify-between" style={{ marginBottom: 10 }}>
                <span style={{ color: t.dim, fontSize: "var(--type-badge)", fontWeight: 650 }}>{formatH2HDate(meeting.date)}</span>
                <span style={{ color: t.dim, background: t.chip, borderRadius: 99, padding: "4px 8px", fontSize: "var(--type-badge)", fontWeight: 600 }}>{meeting.competitionName}</span>
              </div>
              <div className="grid items-center" style={{ gridTemplateColumns: "32px minmax(0, 1fr)", columnGap: 5 }}>
                <span className="inline-flex items-center justify-center rounded-full" style={{ width: 30, height: 22, background: t.chip, color: t.dim, fontSize: "var(--type-badge)", fontWeight: 800 }}>{meeting.shootout ? "PEN" : "FT"}</span>
                <div className="flex items-center justify-center" style={{ gap: 7, minWidth: 0 }}>
                  <span className="truncate" style={{ flex: 1, color: t.text, textAlign: "right", fontSize: "var(--type-label)", fontWeight: 700 }}>{historicalHome.name}</span>
                  <Crest color={historicalHome.color} logo={historicalHome.logoUrl} label={historicalHome.name} size={27} ring={t.divider} />
                  <strong style={{ color: t.text, fontSize: "var(--type-emphasis)", minWidth: 39, textAlign: "center", whiteSpace: "nowrap" }}>{meeting.homeScore} - {meeting.awayScore}</strong>
                  <Crest color={historicalAway.color} logo={historicalAway.logoUrl} label={historicalAway.name} size={27} ring={t.divider} />
                  <span className="truncate" style={{ flex: 1, color: t.text, textAlign: "left", fontSize: "var(--type-label)", fontWeight: 700 }}>{historicalAway.name}</span>
                </div>
              </div>
            </Link>
          );
        })}
      </Card>
    </div>
  );
}

function H2HCount({ value, label, color, textColor, t }) {
  return (
    <div className="flex flex-col items-center">
      <span className="inline-flex items-center justify-center rounded-full" style={{ minWidth: 46, height: 32, padding: "0 11px", background: color, color: textColor, fontSize: "var(--type-emphasis)" }}>{value}</span>
      <span style={{ color: t.text, fontSize: "var(--type-label)", fontWeight: 650, marginTop: 7 }}>{label}</span>
    </div>
  );
}

function formatH2HDate(value) {
  if (!value) return "Date unavailable";
  const date = new Date(`${value}T12:00:00`);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "numeric",
    month: "short",
    year: "numeric",
  }).format(date);
}
