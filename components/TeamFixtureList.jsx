"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Crest, StatusChip } from "@/components/ui";
import { cachePublicMatch } from "@/lib/matchCache";
import { teamFixtureDisplay, visibleFixtureCompetition } from "@/lib/team-fixture-display.mjs";
import { formatMatchDate } from "@/lib/match-date.mjs";
import styles from "./FixtureRefinement.module.css";

function FixtureTeam({ id, teams, display, home, t }) {
  const team = teams[id] || { name: "TBD" };
  const name = team.displayName || team.name || "TBD";
  const crossedOut = display.cancelled || Boolean(id && id === display.penLoser);
  const nameElement = <span className={styles.name} title={team.fullName || team.name}
    style={{ color: crossedOut ? "var(--tl-color-dim)" : "var(--tl-color-text)", textDecoration: crossedOut ? "line-through" : undefined }}>{name}</span>;
  const crest = <span className={styles.crest}><Crest logo={team.logoUrl} label={name} size={28} ring={t.divider} /></span>;
  return <span className={home ? styles.homeSide : styles.awaySide}>{home ? <>{nameElement}{crest}</> : <>{crest}{nameElement}</>}</span>;
}

function TeamFixture({ match, teams, teamId, t, now }) {
  const display = teamFixtureDisplay(match, teamId);
  const competition = visibleFixtureCompetition(match);
  const date = formatMatchDate(match.date, { weekday: true, fallback: "Date TBC" });
  const remember = () => cachePublicMatch(match, teams);
  const summary = [display.outcomeLabel, display.decidedOnPens ? (display.penLoser === teamId ? "eliminated on penalties" : "won shootout") : null].filter(Boolean).join("; ");
  return <Link href={`/match/${match.id}`} onPointerDown={remember} onClick={remember} onFocus={remember}
    className={styles.teamFixture} style={{ "--fixture-text": "var(--tl-color-text)", "--fixture-muted": "var(--tl-color-dim)", "--fixture-line": "var(--tl-color-divider)", "--fixture-hover": "var(--tl-color-pill)" }}>
    <span className={styles.fixtureMeta}>
      <span className={styles.fixtureDate}>{date}</span>
      {competition && <span className={styles.competitionMeta} title={competition}>{competition}</span>}
    </span>
    <span className={styles.teamFixtureBody}>
      <FixtureTeam id={match.home} teams={teams} display={display} home t={t} />
      <span className={styles.teamScore}>
        <strong className={display.resultColor ? styles.resultChip : styles.plainScore} title={summary || undefined}
          aria-label={summary ? `${display.scoreText}, ${summary}` : undefined}
          style={{
            background: display.resultColor || "transparent",
            color: display.resultColor ? "#FFFFFF" : display.showScore ? "var(--tl-color-text)" : "var(--tl-color-dim)",
            textDecoration: display.cancelled ? "line-through" : undefined,
          }}>{display.scoreText}</strong>
        {display.decidedOnPens && <span className={styles.penalty}>PEN</span>}
      </span>
      <FixtureTeam id={match.away} teams={teams} display={display} t={t} />
    </span>
    {match.venueName && <span className={styles.fixtureVenue}>{match.venueName}</span>}
    {display.showStatus && <span className={styles.teamStatus}><StatusChip m={match} t={t} now={now} /></span>}
  </Link>;
}

export default function TeamFixtureList({ matches, teams, teamId, t }) {
  const [now, setNow] = useState(0);
  const live = matches.some(match => ["live", "et_live"].includes(match.status));
  useEffect(() => {
    if (!live) return undefined;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const interval = window.setInterval(tick, 15000);
    return () => { window.clearTimeout(first); window.clearInterval(interval); };
  }, [live]);
  return <div className={styles.teamList}>
    {matches.map(match => <TeamFixture key={match.id} match={match} teams={teams} teamId={teamId} t={t} now={now || undefined} />)}
  </div>;
}
