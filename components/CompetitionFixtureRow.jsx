"use client";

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
  const name = (team, id) => <span title={team.name} className="tl-fixture-name" style={{ color: loser && loser === id ? t.dim : t.text, textDecoration: loser && loser === id || cancelled ? "line-through" : undefined }}>{team.displayName || team.name}</span>;
  return <Link href={`/match/${match.id}`} onPointerDown={remember} onClick={remember} className="tl-competition-fixture" style={{ borderTop: first ? "none" : `1px solid ${t.divider}`, color: t.text }}>
    {detail && <span className="tl-fixture-detail" style={{ color: t.dim }}>{detail}</span>}
    <span className="tl-fixture-side tl-fixture-home">{name(home, match.home)}<Crest logo={home.logoUrl} size={24} ring={t.divider} /></span>
    <span className="tl-fixture-middle">
      <strong style={{ color: scored ? t.text : t.dim, textDecoration: cancelled ? "line-through" : undefined }}>{scored ? `${match.hs} - ${match.as}` : match.time || "TBD"}</strong>
      {match.abandoned ? <small style={{ color: t.dim }}>Abandoned</small> : match.shootout ? <small style={{ color: t.dim }}>PEN</small> : cancelled ? <small style={{ color: t.dim }}>CANC</small> : match.status !== "ft" && <StatusChip m={match} t={t} now={now} />}
    </span>
    <span className="tl-fixture-side"><Crest logo={away.logoUrl} size={24} ring={t.divider} />{name(away, match.away)}</span>
  </Link>;
}
