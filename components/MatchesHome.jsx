"use client";
import { isMatchInProgress } from "@/lib/shootout-phase.mjs";
import fixtureStyles from "./FixtureRefinement.module.css";
import { memo, useState, useEffect, useMemo, useRef, useId } from "react";
import Link from "next/link";
import CompetitionLink from "@/components/CompetitionLink";
import { Menu, ChevronUp, ChevronDown, Trophy, Zap } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { getHome, peekHome, getMatch, peekMatch } from "@/lib/db";
import { cachePublicMatch } from "@/lib/matchCache";
import { supabase } from "@/lib/supabase";
import { watchPublicRefresh } from "@/lib/public-refresh.mjs";
import { Crest, BottomNav, StatusChip } from "@/components/ui";
import MatchNotificationButton from "@/components/MatchNotificationButton";
import { shootoutLoser } from "@/lib/tournament.mjs";
import { compactEditionLabel, competitionPagePath, dailyFixtureGroups, homeFixtureSections, shortStageLabel } from "@/lib/home-fixtures.mjs";
import MatchDateCalendar from "@/components/MatchDateCalendar";
import { DATE_SWIPE_SETTLE_MS, dateSwipeAxis, dateSwipeDirection, dateSwipeOffset, dateSwipeShouldCommit } from "@/lib/date-swipe-motion.mjs";

// Keep the selected day when returning from a match during this session.
let previousDate = null;
function localDateKey(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function addLocalDays(date, amount) {
  const next = new Date(date);
  next.setHours(12, 0, 0, 0);
  next.setDate(next.getDate() + amount);
  return next;
}

function dateLabel(date, today) {
  const difference = Math.round((date.getTime() - today.getTime()) / 86400000);
  if (difference === -1) return "Yesterday";
  if (difference === 0) return "Today";
  if (difference === 1) return "Tomorrow";
  const weekday = date.toLocaleDateString(undefined, { weekday: "short" });
  const month = date.toLocaleDateString(undefined, { month: "short" });
  return `${weekday} ${month} ${date.getDate()}`;
}

function MatchRow({ m, teams, t, now }) {
  const h = teams[m.home] || { name: "TBD", color: "#555" };
  const a = teams[m.away] || { name: "TBD", color: "#555" };
  const homeName = h.displayName || h.name;
  const awayName = a.displayName || a.name;
  const loser = shootoutLoser(m);
  const showScore = m.abandoned || ["live", "ht", "ft", "awarded", "et_live", "et_ht"].includes(m.status);
  const rememberMatch = () => cachePublicMatch(m, teams);
  const warmMatch = () => {
    rememberMatch();
    if (peekMatch(m.id)) return;
    getMatch(m.id)
      .then((next) => {
        if (next?.match) cachePublicMatch(next.match, next.teams, next.detail);
      })
      .catch(() => {});
  };
  const teamNameStyle = {
    color: t.text,
    fontSize: "var(--fixture-team-size)",
    fontWeight: 500,
    lineHeight: 1.16,
    whiteSpace: "nowrap",
    overflow: "hidden",
    textOverflow: "ellipsis",
  };
  const nameStyle = (id) => loser && id === loser
    ? { ...teamNameStyle, color: t.dim, textDecoration: "line-through" }
    : teamNameStyle;
  return (
    <div className={`fixture-match-row relative grid items-center ${fixtureStyles.homeRow}`}>
      <Link
        href={`/match/${m.id}`}
        onPointerEnter={warmMatch}
        onPointerDown={warmMatch}
        onFocus={warmMatch}
        onTouchStart={warmMatch}
        onClick={warmMatch}
        aria-label={`${homeName} versus ${awayName}, ${showScore ? `${m.hs} to ${m.as}` : m.time || "time to be confirmed"}`}
        className="fixture-match-link absolute inset-0"
        style={{ textDecoration: "none" }}
      >
        <span className="sr-only">Open match</span>
      </Link>
      <div className="fixture-status-slot relative z-10 pointer-events-none"><StatusChip m={m} t={t} now={now} /></div>
      <div className="relative z-10 flex items-center justify-end min-w-0 pointer-events-none" style={{ gap: 5 }}>
        <span className="fixture-team-name min-w-0 text-right" style={nameStyle(m.home)}>{homeName}</span>
        <Crest color={h.color} logo={h.logoUrl} label={homeName} size={27} ring={t.divider} />
      </div>
      <div className="relative z-10 flex flex-col items-center justify-center gap-0.5 text-center min-w-0 pointer-events-none">
        {showScore
          ? <span className="fixture-match-time" style={{ color: t.text, fontSize: "var(--fixture-score-size, 15px)", fontWeight: 750, whiteSpace: "nowrap" }}>{m.hs} - {m.as}</span>
          : <span className="fixture-match-time" style={{ color: t.dim, fontSize: "var(--fixture-score-size, 15px)", fontWeight: 700, whiteSpace: "nowrap", textDecoration: ["postponed", "cancelled"].includes(m.status) ? "line-through" : "none" }}>{m.time || "TBD"}</span>}
      </div>
      <div className="relative z-10 flex items-center justify-start min-w-0 pointer-events-none" style={{ gap: 5 }}>
        <Crest color={a.color} logo={a.logoUrl} label={awayName} size={27} ring={t.divider} />
        <span className="fixture-team-name min-w-0 text-left" style={nameStyle(m.away)}>{awayName}</span>
      </div>
      {m.status === "scheduled" && (
        <div className="relative z-20 flex items-center justify-center">
          <MatchNotificationButton matchId={m.id} status={m.status} color={t.dim} size={14} />
        </div>
      )}
      {m.status !== "scheduled" && <span />}
    </div>
  );
}

function Group({ c, teams, t, now }) {
  const [open, setOpen] = useState(true);
  const groups = dailyFixtureGroups(c.matches);
  const fixturesId = useId();
  const href = competitionPagePath(c);
  const season = compactEditionLabel(c.sub);
  const showSeason = season && season.toLowerCase() !== c.name.trim().toLowerCase();
  const heading = `${c.name}${c.stage ? `, ${c.stage}` : ""}${showSeason ? `, ${c.sub}` : ""}`;
  const title = <>
    <CompetitionMark competition={c} t={t} />
    <span className="fixture-competition-name" style={{ color: t.text }}>{c.name}</span>
    {c.stage && <span className="fixture-stage-label" style={{ color: t.dim }}>
      <span aria-hidden="true" className="fixture-stage-full">- {c.stage}</span>
      <span aria-hidden="true" className="fixture-stage-short">- {shortStageLabel(c.stage)}</span>
    </span>}
    {showSeason && <span className="fixture-season-label" style={{ color: t.dim }}>{season}</span>}
  </>;
  return (
    <section className={`fixture-group ${fixtureStyles.homeGroup}`} style={{ background: t.card, borderColor: t.divider }} aria-label={heading}>
      <div className="fixture-group-header" style={{ background: t.groupHead }}>
        {href ? <CompetitionLink competitionId={c.id} href={href} aria-label={`Open ${heading}`} title={heading} className="fixture-competition-link">{title}</CompetitionLink>
          : <div className="fixture-competition-link" title={heading}>{title}</div>}
        <button type="button" aria-label={`${open ? "Collapse" : "Expand"} ${heading} fixtures`} aria-expanded={open} aria-controls={fixturesId}
          onClick={() => setOpen((value) => !value)} className="fixture-collapse-button" style={{ color: t.dim }}>
          {open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </button>
      </div>
      <div id={fixturesId} hidden={!open}>
      {open && groups.map(({ group, label, matches }) => (
        <div key={group} className="fixture-stage-group">
          {label && <h3 className="fixture-group-label" style={{ color: t.dim }}>{label}</h3>}
          {matches.map((m) => <MatchRow key={m.id} m={m} teams={teams} t={t} now={now} />)}
        </div>
      ))}
      </div>
    </section>
  );
}

function CompetitionMark({ competition, t }) {
  const isImecLogo = competition.name === "IMEC" &&
    /\/imec-logo\.jpeg(?:[?#]|$)/i.test(competition.logoUrl || "");
  if (isImecLogo) {
    return (
      <span aria-hidden="true" className="relative inline-block shrink-0 overflow-hidden rounded-full" style={{ width: 30, height: 30 }}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={competition.logoUrl} width={64} height={64} alt="" style={{ position: "absolute", width: 64, height: 64, maxWidth: "none", left: -17, top: -10 }} />
      </span>
    );
  }
  if (competition.logoUrl) {
    return (
      <span className="inline-flex items-center justify-center shrink-0" style={{ width: 22, height: 22 }}>
        {/* Competition media is uploaded and controlled by administrators. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={competition.logoUrl} width={20} height={20} alt="" style={{ width: 20, height: 20, objectFit: "contain" }} />
      </span>
    );
  }
  const flag = competitionFlag(competition.country);
  if (flag) return <span aria-hidden="true" className="inline-flex items-center justify-center shrink-0" style={{ width: 22, height: 22, fontSize: "var(--type-subheading)" }}>{flag}</span>;
  return <span className="inline-flex items-center justify-center shrink-0" style={{ width: 22, height: 22 }}><Trophy size={17} color={t.yellow} strokeWidth={2.1} /></span>;
}

function competitionFlag(country) {
  const countryCodes = { ghana: "GH", england: "GB", italy: "IT", spain: "ES", germany: "DE", france: "FR" };
  const code = countryCodes[String(country || "").trim().toLowerCase()];
  return code ? [...code].map((letter) => String.fromCodePoint(127397 + letter.charCodeAt(0))).join("") : "";
}

export default function MatchesHome() {
  const { t, mode, toggle } = useTheme();
  const [liveOnly, setLiveOnly] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [calendarOpen, setCalendarOpen] = useState(false);
  const [data, setData] = useState(() => peekHome({ allowStale: true }));
  const [loadFailed, setLoadFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [now, setNow] = useState(0);
  const dateStripRef = useRef(null);
  const dateSwipeRef = useRef(null);
  const dateSwipeTimer = useRef(null);
  const swipeClickUntil = useRef(0);
  const [swipeMotion, setSwipeMotion] = useState(null);
  const todayKey = now ? localDateKey(new Date(now)) : "";
  const [selectedDateOverride, setSelectedDateOverride] = useState(() => previousDate);
  const selectedDate = selectedDateOverride || todayKey;
  const dateWindow = useMemo(() => {
    if (!todayKey || !selectedDate) return [];
    const today = new Date(`${todayKey}T12:00:00`);
    const centreDate = new Date(`${selectedDate}T12:00:00`);
    return Array.from({ length: 13 }, (_, index) => {
      const offset = index - 6;
      const date = addLocalDays(centreDate, offset);
      return { key: localDateKey(date), label: dateLabel(date, today) };
    });
  }, [selectedDate, todayKey]);

  useEffect(() => {
    let alive = true;
    let refreshTimer;
    const load = (force = false) => getHome({ force }).then((next) => {
      if (alive) { setData(next); setLoadFailed(false); }
    }).catch(() => { if (alive) setLoadFailed(true); });
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => load(true), 140);
    };
    load(retry > 0);
    const firstTick = window.setTimeout(() => setNow(Date.now()), 0);
    const ticker = window.setInterval(() => setNow(Date.now()), 15000);
    let channel;
    if (supabase) {
      channel = supabase.channel("touchline-home")
        .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "teams" }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "tournament_editions" }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "competitions" }, scheduleRefresh)
        .subscribe();
    }
    const stopRefresh = supabase ? watchPublicRefresh(scheduleRefresh) : () => {};
    return () => {
      stopRefresh();
      alive = false;
      window.clearTimeout(refreshTimer);
      window.clearTimeout(firstTick);
      window.clearInterval(ticker);
      if (channel) supabase.removeChannel(channel);
    };
  }, [retry]);

  useEffect(() => {
    if (!selectedDate) return undefined;
    const centreSelectedDate = window.setTimeout(() => {
      const selectedButton = dateStripRef.current?.querySelector(`[data-date="${selectedDate}"]`);
      selectedButton?.scrollIntoView({ behavior: "auto", block: "nearest", inline: "center" });
    }, 0);
    return () => window.clearTimeout(centreSelectedDate);
  }, [selectedDate]);

  const oldestMatchDate = useMemo(() => {
    let oldest = null;
    for (const competition of data?.competitions || []) {
      for (const match of competition.matches || []) {
        if (match.date && (!oldest || match.date < oldest)) oldest = match.date;
      }
    }
    return oldest;
  }, [data]);

  useEffect(() => () => window.clearTimeout(dateSwipeTimer.current), []);

  const clearDateSwipe = () => {
    window.clearTimeout(dateSwipeTimer.current);
    dateSwipeTimer.current = null;
    dateSwipeRef.current = null;
    setSwipeMotion(null);
  };

  const selectDate = (dateKey) => {
    clearDateSwipe();
    const returningToToday = dateKey === todayKey;
    previousDate = returningToToday ? null : dateKey;
    setSelectedDateOverride(previousDate);
    setLiveOnly(false);
  };

  const adjacentDate = (dateKey, direction) =>
    localDateKey(addLocalDays(new Date(`${dateKey}T12:00:00`), direction));

  const startDateSwipe = (event) => {
    if (dateSwipeTimer.current !== null || !data || !selectedDate || event.touches.length !== 1) return;
    const touch = event.touches[0];
    const width = event.currentTarget.querySelector(".fixture-day-viewport")?.clientWidth || event.currentTarget.clientWidth;
    if (!width) return;
    dateSwipeRef.current = { id: touch.identifier, x: touch.clientX, y: touch.clientY, width, date: selectedDate, axis: null, offset: 0, direction: 0 };
  };

  const drawDateSwipe = (start, dx) => {
    start.offset = dateSwipeOffset(dx, start.width);
    if (start.offset) start.direction = dateSwipeDirection(start.offset);
    if (!start.direction) return;
    setSwipeMotion({ date: start.date, targetDate: adjacentDate(start.date, start.direction), direction: start.direction, width: start.width, offset: start.offset, settling: false });
  };

  const settleDateSwipe = (start, commit) => {
    dateSwipeRef.current = null;
    if (!start.direction) return;
    swipeClickUntil.current = Date.now() + 350;
    const targetDate = adjacentDate(start.date, start.direction);
    const finish = () => commit ? selectDate(targetDate) : clearDateSwipe();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      finish();
      return;
    }
    setSwipeMotion({ date: start.date, targetDate, direction: start.direction, width: start.width, offset: commit ? -start.direction * start.width : 0, settling: true });
    dateSwipeTimer.current = window.setTimeout(finish, DATE_SWIPE_SETTLE_MS);
  };

  const moveDateSwipe = (event) => {
    const start = dateSwipeRef.current;
    if (!start) return;
    if (event.touches.length !== 1 || start.date !== selectedDate) {
      settleDateSwipe(start, false);
      return;
    }
    const touch = Array.from(event.touches).find((item) => item.identifier === start.id);
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    start.axis ||= dateSwipeAxis(dx, dy);
    if (start.axis !== "horizontal") return;
    swipeClickUntil.current = Date.now() + 350;
    drawDateSwipe(start, dx);
  };

  const finishDateSwipe = (event) => {
    const start = dateSwipeRef.current;
    if (!start) return;
    const touch = Array.from(event.changedTouches).find((item) => item.identifier === start.id);
    if (!touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (start.axis !== "horizontal" || start.date !== selectedDate) {
      dateSwipeRef.current = null;
      return;
    }
    const commit = dateSwipeShouldCommit(dx, dy);
    if (commit) start.direction = dateSwipeDirection(dx);
    settleDateSwipe(start, commit);
  };

  const cancelDateSwipe = () => {
    if (dateSwipeRef.current) settleDateSwipe(dateSwipeRef.current, false);
  };

  const motion = swipeMotion?.date === selectedDate ? swipeMotion : null;
  const adjacentKey = motion?.targetDate;
  const comps = useMemo(() => fixturesForDay(data, selectedDate, todayKey, liveOnly), [data, selectedDate, todayKey, liveOnly]);
  const adjacentComps = useMemo(() => fixturesForDay(data, adjacentKey, todayKey, false), [data, adjacentKey, todayKey]);
  const selectedLabel = dateWindow.find((day) => day.key === selectedDate)?.label || selectedDate;

  return (
    <div className="touchline-public-shell matches-board" style={{ background: t.bg, color: t.text, "--fixture-accent": t.accent, "--fixture-divider": t.divider, "--fixture-hover": t.pill, maxWidth: 480, margin: "0 auto", minHeight: "100vh" }}>
      <div className="touchline-public-header-row flex items-center justify-between px-4 sticky top-0 z-30" style={{ background: t.card, height: 54 }}>
        <span className="fixture-brand inline-flex items-center" style={{ color: t.text, fontSize: "var(--type-heading)", fontWeight: 800, letterSpacing: -0.6, gap: 3 }}>
          <Zap size={18} color={t.accent} fill={t.accent} strokeWidth={1.7} />Touchline
        </span>
        <div className="relative flex items-center gap-2">
          <div className="flex items-center rounded-full overflow-hidden" style={{ width: 118, background: t.pill, border: `1px solid ${t.pillBorder}`, height: 44 }}>
            <button type="button" aria-pressed={liveOnly} onClick={() => setLiveOnly((v) => !v)} className="flex flex-1 items-center justify-center gap-1.5 h-full">
              <span className="inline-block rounded-full" style={{ width: 7, height: 7, background: liveOnly ? t.red : t.dim }} />
              <span style={{ color: liveOnly ? t.text : t.dim, fontSize: "var(--type-body)", fontWeight: 700 }}>Live</span>
            </button>
            <div style={{ width: 1, height: 20, background: t.pillBorder }} />
            <button type="button" onClick={() => setCalendarOpen(true)} aria-label="Open match calendar" className="relative flex items-center justify-center h-full" style={{ width: 42, color: t.text }}>
              <span className="relative inline-flex items-center justify-center rounded" style={{ width: 20, height: 19, border: `2px solid ${t.text}`, fontSize: "var(--type-badge)", fontWeight: 800, lineHeight: 1 }}>
                <span style={{ position: "absolute", left: -2, right: -2, top: 3, height: 2, background: t.text }} />
                <span style={{ paddingTop: 4 }}>{selectedDate ? Number(selectedDate.slice(8, 10)) : ""}</span>
              </span>
            </button>
          </div>
          <button
            type="button"
            aria-label="Open menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
            className="flex items-center justify-center rounded-full"
            style={{ width: 44, height: 44, background: t.pill, border: `1px solid ${t.pillBorder}` }}
          >
            <Menu size={22} color={t.text} />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-10 overflow-hidden rounded-xl z-50" style={{ minWidth: 142, background: t.card, border: `1px solid ${t.divider}`, boxShadow: "0 10px 28px rgba(0,0,0,0.34)" }}>
              <button type="button" onClick={() => { toggle(); setMenuOpen(false); }} className="w-full text-left px-4 py-3" style={{ color: t.text, fontSize: "var(--type-body)", fontWeight: 700 }}>
                {mode === "dark" ? "Light mode" : "Dark mode"}
              </button>
              <Link href="/privacy" onClick={() => setMenuOpen(false)} className="block w-full px-4 py-3" style={{ color: t.text, fontSize: "var(--type-body)", fontWeight: 700 }}>Analytics privacy</Link>
            </div>
          )}
        </div>
      </div>

      <div
        ref={dateStripRef}
        className="fixture-date-strip flex items-center gap-2 px-3 overflow-x-auto no-scrollbar sticky z-20"
        style={{ background: t.card, height: 48, top: 54, scrollSnapType: "x proximity", WebkitOverflowScrolling: "touch", touchAction: "pan-x" }}
        aria-label="Match dates"
      >
        {dateWindow.map((day) => {
          const active = day.key === selectedDate;
          return <button
            type="button"
            key={day.key}
            data-date={day.key}
            onClick={(event) => {
              selectDate(day.key);
              event.currentTarget.scrollIntoView({ behavior: "smooth", block: "nearest", inline: "center" });
            }}
            aria-pressed={active}
            className={`fixture-date-button shrink-0${active ? " is-active" : ""}`}
            style={{ color: active ? t.text : t.faint, fontSize: 14, fontWeight: active ? 750 : 600, whiteSpace: "nowrap", scrollSnapAlign: "center", cursor: "pointer" }}
          >
            {day.label}
          </button>;
        })}
      </div>

      <main
        className="touchline-public-content"
        onTouchStart={startDateSwipe}
        onTouchMove={moveDateSwipe}
        onTouchEnd={finishDateSwipe}
        onTouchCancel={cancelDateSwipe}
        onClickCapture={(event) => {
          if (Date.now() < swipeClickUntil.current) {
            event.preventDefault();
            event.stopPropagation();
          }
        }}
        style={{ touchAction: "pan-y" }}
      >
        <div className="fixture-day-viewport">
          <div
            key={selectedDate || "loading"}
            className={`fixture-day-panel${motion ? " is-moving" : ""}${motion?.settling ? " is-settling" : ""}`}
            style={motion ? { transform: `translate3d(${motion.offset}px, 0, 0)` } : undefined}
          >
            {!data && !loadFailed && <HomeContentShell t={t} />}
            {loadFailed && <div role="alert" className="fixture-empty-state" style={{ background: t.card, color: t.dim }}>
              <p>{data ? "Fixtures could not be refreshed." : "Fixtures could not be loaded."}</p>
              <button type="button" onClick={() => { setLoadFailed(false); setRetry((value) => value + 1); }} style={{ color: t.accent }}>Try again</button>
            </div>}
            {data && <DayFixtures comps={comps} teams={data.teams} t={t} now={now} liveOnly={liveOnly} label={selectedLabel} />}
          </div>
          {motion && data && (
            <div
              key={motion.targetDate}
              className={`fixture-day-panel is-adjacent is-moving${motion.settling ? " is-settling" : ""}`}
              aria-hidden="true"
              inert
              style={{ transform: `translate3d(${motion.direction * motion.width + motion.offset}px, 0, 0)` }}
            >
              <DayFixtures comps={adjacentComps} teams={data.teams} t={t} now={now} liveOnly={false} label={dateWindow.find((day) => day.key === motion.targetDate)?.label || motion.targetDate} />
            </div>
          )}
        </div>
      </main>

      {selectedDate && selectedDate !== todayKey && (
        <button
          type="button"
          onClick={() => selectDate(todayKey)}
          className="fixture-today-button fixed left-1/2 -translate-x-1/2 rounded-full"
          style={{ bottom: "calc(max(12px, env(safe-area-inset-bottom)) + 68px)", zIndex: 45, minWidth: 68, height: 36, padding: "0 14px", background: t.card, color: t.text, border: `1px solid ${t.divider}`, fontSize: "var(--type-label)", fontWeight: 700 }}
        >
          Today
        </button>
      )}

      <BottomNav t={t} active="Matches" />
      <MatchDateCalendar open={calendarOpen} selectedDate={selectedDate} oldestMatchDate={oldestMatchDate} t={t} onSelect={selectDate} onClose={() => setCalendarOpen(false)} />
    </div>
  );
}

function fixturesForDay(data, dateKey, todayKey, liveOnly) {
  if (!data || !dateKey) return [];
  return data.competitions
    .map((competition) => ({
      ...competition,
      matches: competition.matches.filter((match) => {
        const onSelectedDate = (match.date || todayKey) === dateKey;
        const passesLiveFilter = !liveOnly || isMatchInProgress(match);
        return onSelectedDate && passesLiveFilter;
      }),
    }))
    .filter((competition) => competition.matches.length);
}

const DayFixtures = memo(function DayFixtures({ comps, teams, t, now, liveOnly, label }) {
  return <>
    {comps.flatMap((c) => homeFixtureSections(c).map((section) => (
      <Group key={`${c.id}:${section.key}`} c={section} teams={teams} t={t} now={now} />
    )))}
    {comps.length === 0 && (
      <div className="fixture-empty-state" style={{ background: t.card, color: t.dim }}>
        {liveOnly ? `No live matches on ${label}.` : `No matches scheduled for ${label}.`}
      </div>
    )}
  </>;
});

function HomeContentShell({ t }) {
  return <div aria-hidden="true">
    {[0, 1].map((group) => (
      <div key={group} className="fixture-group" style={{ background: t.card, borderColor: t.divider }}>
        <div style={{ height: 48, background: t.groupHead, borderBottom: `1px solid ${t.divider}` }} />
        {[0, 1, 2].map((row) => (
          <div key={row} className="grid items-center px-5" style={{ height: 56, gridTemplateColumns: "1fr 54px 1fr", borderTop: row ? `1px solid ${t.divider}` : "none" }}>
            <div className="rounded-md justify-self-end" style={{ width: 96, height: 13, background: t.chip }} />
            <div className="rounded-md justify-self-center" style={{ width: 34, height: 13, background: t.chip }} />
            <div className="rounded-md" style={{ width: 96, height: 13, background: t.chip }} />
          </div>
        ))}
      </div>
    ))}
  </div>;
}
