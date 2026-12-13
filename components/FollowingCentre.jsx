"use client";

import Link from "next/link";
import CompetitionLink from "@/components/CompetitionLink";
import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { BottomNav, Crest, StatusChip } from "@/components/ui";
import { getHome } from "@/lib/db";
import { toggleFollow, useFollowing } from "@/lib/following";
import { useTheme } from "@/lib/theme";
import { formatMatchDate } from "@/lib/match-date.mjs";

const sections = [["team", "Teams", "/team/"], ["competition", "Competitions", "/league/"], ["match", "Saved matches", "/match/"]];
const isLive = (match) => ["live", "ht", "et_live", "et_ht"].includes(match.status);

export default function FollowingCentre() {
  const { t } = useTheme();
  const items = useFollowing();
  const hasItems = items.length > 0;
  const [feed, setFeed] = useState(null);
  const [failed, setFailed] = useState(false);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (!hasItems) return;
    let active = true;
    const refresh = async () => {
      try {
        const home = await getHome({ force: true });
        if (active) {
          setFeed(home);
          setFailed(false);
          setNow(Date.now());
        }
      } catch {
        if (active) setFailed(true);
      }
    };
    refresh();
    const timer = window.setInterval(refresh, 15000);
    return () => { active = false; window.clearInterval(timer); };
  }, [hasItems]);

  const follows = (type) => new Set(items.filter((item) => item.type === type).map(({ id }) => id));
  const teamIds = follows("team");
  const competitionIds = follows("competition");
  const matchIds = follows("match");
  const fixtures = (feed?.competitions || []).flatMap((competition) =>
    competition.matches.filter((match) => (isLive(match) || match.status === "scheduled") &&
      (competitionIds.has(competition.id) || teamIds.has(match.home) || teamIds.has(match.away) || matchIds.has(match.id))))
    .sort((a, b) => Number(isLive(b)) - Number(isLive(a)) ||
      `${a.date || "9999"} ${a.time || ""}`.localeCompare(`${b.date || "9999"} ${b.time || ""}`))
    .slice(0, 30);
  const teamName = (id) => feed?.teams?.[id]?.name || "TBD";
  return <div className="touchline-public-shell min-h-screen pb-24" style={{ background: t.bg, color: t.text }}>
    <main className="mx-auto max-w-4xl space-y-4 px-3 py-5">
      <h1 className="text-2xl font-extrabold">Following</h1>
      {!hasItems ? <p className="rounded-2xl p-4" style={{ background: t.card }}>
        Follow a team, competition or match to see it here. <Link className="font-bold underline" href="/search">Find a team or competition</Link>
      </p> : <>
        <section className="rounded-2xl p-4" style={{ background: t.card }}>
          <h2 className="mb-2 text-lg font-bold">Live and upcoming</h2>
          {failed && <p role="status">Live fixtures could not be refreshed.</p>}
          {!feed && !failed && <p role="status">Loading fixtures…</p>}
          {feed && !fixtures.length && <p style={{ color: t.dim }}>No live or upcoming fixtures.</p>}
          {fixtures.map((match) => <Link href={`/match/${match.id}`} key={match.id} className="flex min-h-12 items-center gap-3 border-b py-2 last:border-b-0" style={{ borderColor: t.divider }}>
            {isLive(match) ? <StatusChip m={match} t={t} now={now} /> : <span className="shrink-0 text-xs" style={{ color: t.dim }}>{formatMatchDate(match.date)} {match.time}</span>}
            <span className="min-w-0 flex-1 text-sm font-semibold">{teamName(match.home)} {isLive(match) ? `${match.hs ?? 0} - ${match.as ?? 0}` : "vs"} {teamName(match.away)}</span>
          </Link>)}
        </section>
        {sections.map(([type, title, href]) => {
          const saved = items.filter((item) => item.type === type);
          if (!saved.length) return null;
          return <section key={type} className="rounded-2xl p-4" style={{ background: t.card }}>
            <h2 className="mb-2 text-lg font-bold">{title}</h2>
            {saved.map((item) => {
              const current = type === "team" ? feed?.teams?.[item.id] : type === "competition" ? feed?.competitions?.find((entry) => entry.id === item.id) : null;
              const name = current?.name || item.name;
              const SavedLink = type === "competition" ? CompetitionLink : Link;
              return <div key={item.id} className="flex min-h-12 items-center gap-2">
                <SavedLink {...(type === "competition" ? { competitionId: item.id } : {})} href={href + encodeURIComponent(item.id)} className="flex min-w-0 flex-1 items-center gap-2 text-sm font-semibold">
                  {type !== "match" && <Crest logo={current?.logoUrl || item.logoUrl} size={25} />}{name}
                </SavedLink>
                <button type="button" className="grid h-10 w-10 shrink-0 place-items-center rounded-full" aria-label={`Unfollow ${name}`} onClick={() => {
                  if (!toggleFollow(item)) setFailed(true);
                }}><X size={17} /></button>
              </div>;
            })}
          </section>;
        })}
      </>}
    </main>
    <BottomNav t={t} active="Following" />
  </div>;
}
