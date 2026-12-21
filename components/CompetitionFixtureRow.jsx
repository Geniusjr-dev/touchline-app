"use client";

import fixtureStyles from "./FixtureRefinement.module.css";
import Link from "next/link";
import { Crest, StatusChip } from "@/components/ui";
import { cachePublicMatch } from "@/lib/matchCache";
import { shootoutLoser } from "@/lib/tournament.mjs";

export default function CompetitionFixtureRow({ match, teams, t, now, first = false, detail }) {
  const home = teams[match.home] || { name: "TBD" };
  const away = teams[match.away] || { name: "TBD" };
  const loser = shootoutLoser(match);
  const scored = match.abandoned || ["live", "ht", "et_live", "et_ht", "ft", "awarded"].includes(match.status);
  const cancelled = match.status === "cancelled";
  const remember = () => cachePublicMatch(match, teams);
  const name = (team, id) => <span title={team.name} className="tl-fixture-name" style={{ color: loser && loser === id ? "var(--tl-color-dim)" : "var(--tl-color-text)", textDecoration: loser && loser === id || cancelled ? "line-through" : undefined }}>{team.displayName || team.name}</span>;
  return <Link href={`/match/${match.id}`} onPointerDown={remember} onClick={remember} className={`tl-competition-fixture ${fixtureStyles.competitionRow}`} style={{ borderTop: first ? "none" : `1px solid var(--tl-color-divider)`, color: "var(--tl-color-text)" }}>
    {detail && <span className="tl-fixture-detail" style={{ color: "var(--tl-color-dim)" }}>{detail}</span>}
    <span className="fixture-status-slot"><StatusChip m={match} t={t} now={now} /></span>
    <span className="tl-fixture-side tl-fixture-home">{name(home, match.home)}<Crest logo={home.logoUrl} label={home.displayName || home.name} size={27} ring={t.divider} /></span>
    <span className="tl-fixture-middle">
      <strong style={{ color: scored ? "var(--tl-color-text)" : "var(--tl-color-dim)", textDecoration: cancelled ? "line-through" : undefined }}>{scored ? `${match.hs} - ${match.as}` : match.time || "TBD"}</strong>
    </span>
    <span className="tl-fixture-side"><Crest logo={away.logoUrl} label={away.displayName || away.name} size={27} ring={t.divider} />{name(away, match.away)}</span>
    <span aria-hidden="true" />
    {match.venueName && <span className="tl-fixture-venue">{match.venueName}</span>}
  </Link>;
}
