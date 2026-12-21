"use client";
import { isMatchInProgress, isMatchComplete } from "@/lib/shootout-phase.mjs";
import fixtureStyles from "./FixtureRefinement.module.css";
import { useState, useEffect, useMemo, useRef, useId, Fragment } from "react";
import Link from "next/link";
import CompetitionLink from "@/components/CompetitionLink";
import { Menu, ChevronUp, ChevronDown, Trophy } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { getHome, peekHome, getMatch, peekMatch } from "@/lib/db";
import { cachePublicMatch } from "@/lib/matchCache";
import { supabase } from "@/lib/supabase";
import { watchPublicRefresh } from "@/lib/public-refresh.mjs";
import { BrandMark, Crest, BottomNav, StatusChip } from "@/components/ui";
import MatchNotificationButton from "@/components/MatchNotificationButton";
import { shootoutLoser } from "@/lib/tournament.mjs";
import { compactEditionLabel, competitionPagePath, dailyFixtureGroups, homeFixtureSections, shortStageLabel } from "@/lib/home-fixtures.mjs";
import MatchDateCalendar from "@/components/MatchDateCalendar";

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
  const weekday = date.toLocaleDateString("en-GB", { weekday: "short" });
  const month = date.toLocaleDateString("en-GB", { month: "short" });
  return `${weekday} ${date.getDate()} ${month}`;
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
    color: "var(--tl-color-text)",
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
          ? <span className="fixture-match-time" style={{ color: "var(--tl-color-text)", fontSize: "var(--fixture-score-size, 15px)", fontWeight: 750, whiteSpace: "nowrap" }}>{m.hs} - {m.as}</span>
          : <span className="fixture-match-time" style={{ color: "var(--tl-color-dim)", fontSize: "var(--fixture-score-size, 15px)", fontWeight: 700, whiteSpace: "nowrap", textDecoration: ["postponed", "cancelled"].includes(m.status) ? "line-through" : "none" }}>{m.time || "TBD"}</span>}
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
      {m.venueName && <span className="tl-fixture-venue pointer-events-none">{m.venueName}</span>}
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
    <span className="fixture-competition-name" style={{ color: "var(--tl-color-text)" }}>{c.name}</span>
    {c.stage && <span className="fixture-stage-label" style={{ color: "var(--tl-color-dim)" }}>
      <span aria-hidden="true" className="fixture-stage-full">· {c.stage}</span>
      <span aria-hidden="true" className="fixture-stage-short">· {shortStageLabel(c.stage)}</span>
    </span>}
    {showSeason && <span className="fixture-season-label" style={{ color: "var(--tl-color-dim)" }}>· {season}</span>}
  </>;
  return (
    <section className={`fixture-group ${fixtureStyles.homeGroup}`} style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }} aria-label={heading}>
      <div className="fixture-group-header" style={{ background: "var(--tl-color-group-head)" }}>
        {href ? <CompetitionLink competitionId={c.id} href={href} aria-label={`Open ${heading}`} title={heading} className="fixture-competition-link">{title}</CompetitionLink>
          : <div className="fixture-competition-link" title={heading}>{title}</div>}
        <button type="button" aria-label={`${open ? "Collapse" : "Expand"} ${heading} fixtures`} aria-expanded={open} aria-controls={fixturesId}
          onClick={() => setOpen((value) => !value)} className="fixture-collapse-button" style={{ color: "var(--tl-color-dim)" }}>
          {open ? <ChevronUp size={17} /> : <ChevronDown size={17} />}
        </button>
      </div>
      <div id={fixturesId} hidden={!open}>
      {open && groups.map(({ group, label, matches }) => (
        <div key={group} className="fixture-stage-group">
          {label && <h3 className="fixture-group-label" style={{ color: "var(--tl-color-dim)" }}>{label}</h3>}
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
  if (flag) return <span aria-hidden="true" className="inline-flex items-center justify-center shrink-0" style={{ width: 22, height: 22, fontSize: "var(--type-badge)", fontWeight: 750, color: "var(--tl-color-dim)", background: "var(--tl-color-chip)", borderRadius: 4 }}>{flag}</span>;
  return <span className="inline-flex items-center justify-center shrink-0" style={{ width: 22, height: 22 }}><Trophy size={17} color={t.dim} strokeWidth={2.1} /></span>;
}

function competitionFlag(country) {
  const countryCodes = { ghana: "GH", england: "GB", italy: "IT", spain: "ES", germany: "DE", france: "FR" };
  const code = countryCodes[String(country || "").trim().toLowerCase()];
  return code || "";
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

  const selectDate = (dateKey) => {
    const returningToToday = dateKey === todayKey;
    previousDate = returningToToday ? null : dateKey;
    setSelectedDateOverride(previousDate);
    setLiveOnly(false);
  };

  const shiftSelectedDate = (amount) => {
    if (!selectedDate) return;
    selectDate(localDateKey(addLocalDays(new Date(`${selectedDate}T12:00:00`), amount)));
  };

  const startDateSwipe = (event) => {
    const touch = event.touches[0];
    dateSwipeRef.current = touch ? { x: touch.clientX, y: touch.clientY } : null;
  };

  const finishDateSwipe = (event) => {
    const start = dateSwipeRef.current;
    const touch = event.changedTouches[0];
    dateSwipeRef.current = null;
    if (!start || !touch) return;
    const dx = touch.clientX - start.x;
    const dy = touch.clientY - start.y;
    if (Math.abs(dx) < 52 || Math.abs(dx) < Math.abs(dy) * 1.35) return;
    shiftSelectedDate(dx < 0 ? 1 : -1);
  };

  const comps = !data ? [] : data.competitions
    .map((competition) => ({
      ...competition,
      matches: competition.matches.filter((match) => {
        const onSelectedDate = (match.date || todayKey) === selectedDate;
        const passesLiveFilter = !liveOnly || isMatchInProgress(match);
        return onSelectedDate && passesLiveFilter;
      }),
    }))
    .filter((competition) => competition.matches.length);
  const selectedLabel = dateWindow.find((day) => day.key === selectedDate)?.label || selectedDate;
  const boardSections = selectedDate === todayKey && !liveOnly
    ? [
        { key: "live", label: "Live", include: match => isMatchInProgress(match) },
        { key: "fixtures", label: "Today's fixtures", include: match => !isMatchInProgress(match) && !isMatchComplete(match) && !match.abandoned },
        { key: "results", label: "Results", include: match => !isMatchInProgress(match) && (isMatchComplete(match) || match.abandoned) },
      ]
    : [{ key: "day", label: "", include: () => true }];

  return (
    <div className="touchline-public-shell matches-board" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)", "--fixture-accent": "var(--tl-color-accent)", "--fixture-divider": "var(--tl-color-divider)", "--fixture-hover": "var(--tl-color-pill)", maxWidth: 480, margin: "0 auto", minHeight: "100vh" }}>
      <div className="touchline-public-header-row flex items-center justify-between px-4 sticky top-0 z-30" style={{ background: "var(--tl-color-card)", height: 54 }}>
        <span className="fixture-brand inline-flex items-center" style={{ color: "var(--tl-color-text)", fontSize: "var(--type-heading)", fontWeight: 800, letterSpacing: -0.6, gap: 3 }}>
          <BrandMark />Touchline
        </span>
        <div className="relative flex items-center gap-2">
          <div className="flex items-center rounded-full overflow-hidden" style={{ width: 118, background: "var(--tl-color-pill)", border: `1px solid var(--tl-color-pill-border)`, height: 44 }}>
            <button type="button" aria-pressed={liveOnly} onClick={() => setLiveOnly((v) => !v)} className="flex flex-1 items-center justify-center gap-1.5 h-full">
              <span className="inline-block rounded-full" style={{ width: 7, height: 7, background: liveOnly ? "var(--tl-live-dot)" : "var(--tl-color-dim)" }} />
              <span style={{ color: liveOnly ? "var(--tl-color-text)" : "var(--tl-color-dim)", fontSize: "var(--type-body)", fontWeight: 700 }}>Live</span>
            </button>
            <div style={{ width: 1, height: 20, background: "var(--tl-color-pill-border)" }} />
            <button type="button" onClick={() => setCalendarOpen(true)} aria-label="Open match calendar" className="relative flex items-center justify-center h-full" style={{ width: 42, color: "var(--tl-color-text)" }}>
              <span className="relative inline-flex items-center justify-center rounded" style={{ width: 20, height: 19, border: `2px solid var(--tl-color-text)`, fontSize: "var(--type-badge)", fontWeight: 800, lineHeight: 1 }}>
                <span style={{ position: "absolute", left: -2, right: -2, top: 3, height: 2, background: "var(--tl-color-text)" }} />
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
            style={{ width: 44, height: 44, background: "var(--tl-color-pill)", border: `1px solid var(--tl-color-pill-border)` }}
          >
            <Menu size={22} color={t.text} />
          </button>
          {menuOpen && (
            <div className="absolute right-0 top-10 overflow-hidden rounded-xl z-50" style={{ minWidth: 142, background: "var(--tl-color-card)", border: `1px solid var(--tl-color-divider)`, boxShadow: "var(--tl-shadow)" }}>
              <button type="button" onClick={() => { toggle(); setMenuOpen(false); }} className="w-full text-left px-4 py-3" style={{ color: "var(--tl-color-text)", fontSize: "var(--type-body)", fontWeight: 700 }}>
                {mode === "dark" ? "Light mode" : "Dark mode"}
              </button>
              <Link href="/privacy" onClick={() => setMenuOpen(false)} className="block w-full px-4 py-3" style={{ color: "var(--tl-color-text)", fontSize: "var(--type-body)", fontWeight: 700 }}>Analytics privacy</Link>
            </div>
          )}
        </div>
      </div>

      <div
        ref={dateStripRef}
        className="fixture-date-strip flex items-center gap-2 px-3 overflow-x-auto no-scrollbar sticky z-20"
        style={{ background: "var(--tl-color-card)", height: 48, top: 54, scrollSnapType: "x proximity", WebkitOverflowScrolling: "touch", touchAction: "pan-x" }}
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
            style={{ color: active ? "var(--tl-color-text)" : "var(--tl-color-faint)", fontSize: 14, fontWeight: active ? 750 : 600, whiteSpace: "nowrap", scrollSnapAlign: "center", cursor: "pointer" }}
          >
            {day.label}
          </button>;
        })}
      </div>

      <main className="touchline-public-content" onTouchStart={startDateSwipe} onTouchEnd={finishDateSwipe} style={{ touchAction: "pan-y" }}>
        {!data && !loadFailed && <HomeContentShell t={t} />}
        {loadFailed && <div role="alert" className="fixture-empty-state" style={{ background: "var(--tl-color-card)", color: "var(--tl-color-dim)" }}>
          <p>{data ? "Could not refresh fixtures." : "Could not load fixtures."}</p>
          <button type="button" onClick={() => { setLoadFailed(false); setRetry((value) => value + 1); }} style={{ color: "var(--tl-color-accent)" }}>Try again</button>
        </div>}
        {data && boardSections.map(({ key, label, include }) => {
          const groups = comps.flatMap(c => homeFixtureSections({ ...c, matches: c.matches.filter(include) }).map(section => (
            <Group key={`${c.id}:${section.key}`} c={section} teams={data.teams} t={t} now={now} />
          )));
          return groups.length ? <Fragment key={key}>
            {label && <h2 className="tl-fixture-section-title" style={{ color: "var(--tl-color-text)" }}>{label}</h2>}
            {groups}
          </Fragment> : null;
        })}
        {data && comps.length === 0 && (
          <div className="fixture-empty-state" style={{ background: "var(--tl-color-card)", color: "var(--tl-color-dim)" }}>
            {liveOnly ? "No live matches." : selectedDate === todayKey ? "No matches today. Check back on matchday." : `No matches on ${selectedLabel}.`}
          </div>
        )}
      </main>

      {selectedDate && selectedDate !== todayKey && (
        <button
          type="button"
          onClick={() => selectDate(todayKey)}
          className="fixture-today-button fixed left-1/2 -translate-x-1/2 rounded-full"
          style={{ bottom: "calc(max(12px, env(safe-area-inset-bottom)) + 68px)", zIndex: 45, minWidth: 68, height: 36, padding: "0 14px", background: "var(--tl-color-card)", color: "var(--tl-color-text)", border: `1px solid var(--tl-color-divider)`, fontSize: "var(--type-label)", fontWeight: 700 }}
        >
          Today
        </button>
      )}

      <BottomNav t={t} active="Matches" />
      <MatchDateCalendar open={calendarOpen} selectedDate={selectedDate} oldestMatchDate={oldestMatchDate} t={t} onSelect={selectDate} onClose={() => setCalendarOpen(false)} />
    </div>
  );
}

function HomeContentShell({ t }) {
  return <div aria-hidden="true">
    {[0, 1].map((group) => (
      <div key={group} className="fixture-group" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }}>
        <div style={{ height: 48, background: "var(--tl-color-group-head)", borderBottom: `1px solid var(--tl-color-divider)` }} />
        {[0, 1, 2].map((row) => (
          <div key={row} className="grid items-center px-5" style={{ height: 56, gridTemplateColumns: "1fr 54px 1fr", borderTop: row ? `1px solid var(--tl-color-divider)` : "none" }}>
            <div className="rounded-md justify-self-end" style={{ width: 96, height: 13, background: "var(--tl-color-chip)" }} />
            <div className="rounded-md justify-self-center" style={{ width: 34, height: 13, background: "var(--tl-color-chip)" }} />
            <div className="rounded-md" style={{ width: 96, height: 13, background: "var(--tl-color-chip)" }} />
          </div>
        ))}
      </div>
    ))}
  </div>;
}
