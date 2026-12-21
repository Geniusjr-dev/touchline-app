"use client";
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTheme } from "@/lib/theme";
import { getPlayerCentre, peekPlayerCentre } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { watchPublicRefresh } from "@/lib/public-refresh.mjs";
import { playerAge, playerTotals, profileSeasons, profileSeasonKey } from "@/lib/player-profile.mjs";
import { competitionHeaderColour } from "@/lib/design-system.mjs";
import { formatMatchDate } from "@/lib/match-date.mjs";
import { BottomNav, Crest } from "@/components/ui";
import CompetitionFixtureRow from "@/components/CompetitionFixtureRow";
import ProfileAvatar from "@/components/ProfileAvatar";

export default function PlayerCentre({ id }) {
  const { t } = useTheme();
  const router = useRouter();
  const [data, setData] = useState(() => peekPlayerCentre(id, { allowStale: true }));
  const [error, setError] = useState(false);
  const [tab, setTab] = useState("Overview");
  const [season, setSeason] = useState("all");
  const load = useCallback(async (force = false) => {
    try {
      const value = await getPlayerCentre(id, { force });
      if (value) setData(value); setError(!value);
    } catch { setError(true); }
  }, [id]);
  useEffect(() => {
    load();
    if (!supabase) return;
    let timer;
    const refresh = () => { window.clearTimeout(timer); timer = window.setTimeout(() => load(true), 160); };
    const channel = supabase.channel(`player-centre-${id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "players", filter: `id=eq.${id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "match_lineups", filter: `player_id=eq.${id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `player_id=eq.${id}` }, refresh)
      .on("postgres_changes", { event: "*", schema: "public", table: "events", filter: `assist_player_id=eq.${id}` }, refresh)
      .subscribe();
    const stopRefresh = watchPublicRefresh(refresh, { interval: 60000 });
    return () => { stopRefresh(); window.clearTimeout(timer); supabase.removeChannel(channel); };
  }, [id, load]);
  const back = () => window.history.length > 1 ? router.back() : router.push(data?.team ? `/team/${data.team.id}?tab=squad` : "/search");
  const cardStyle = { background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" };
  if (!data) return <div className="touchline-public-shell tl-profile-shell" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}><main className="touchline-public-content tl-profile-main"><button className="tl-profile-back" onClick={back} aria-label="Go back"><ChevronLeft size={22} /></button><section className="tl-profile-card" style={cardStyle}><p role="status" className="tl-profile-empty">{error ? "Player profile could not be opened." : "Loading player profile…"}</p>{error && <button className="tl-profile-retry" onClick={() => load(true)}>Try again</button>}</section></main><BottomNav t={t} /></div>;
  const { player, team, records, teams } = data;
  const age = playerAge(player.dateOfBirth);
  const seasons = profileSeasons(records.map((record) => record.match));
  const filtered = records.filter((record) => season === "all" || profileSeasonKey(record.match) === season);
  const totals = playerTotals(filtered);
  const metrics = [["Appearances", totals.appearances], ["Starts", totals.starts], ["Goals", totals.goals], ["Assists", totals.assists], ["Yellow cards", totals.yellowCards], ["Red cards", totals.redCards]];
  return <div className="touchline-public-shell tl-profile-shell" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
    <header className="touchline-public-header tl-profile-header" style={{ background: competitionHeaderColour(team?.color), color: "#fff" }}>
      <div className="tl-competition-inner">
        <div className="tl-competition-toolbar"><button onClick={back} className="tl-competition-back" aria-label="Go back"><ChevronLeft size={22} /></button></div>
        <div className="tl-profile-identity"><ProfileAvatar src={player.photoUrl} size={64} /><div className="min-w-0 flex-1"><h1>{player.name}</h1>{player.displayName && player.displayName !== player.name && <p>{player.displayName}</p>}<p>{[player.position, player.country].filter(Boolean).join(" · ")}</p></div>{player.number != null && <span className="tl-profile-number">{player.number}</span>}</div>
        <nav className="touchline-competition-tabs tl-competition-tabrail" aria-label="Player sections">{["Overview", "Matches"].map((item) => <button key={item} aria-pressed={tab === item} onClick={() => setTab(item)}>{item}</button>)}</nav>
      </div>
    </header>
    <main className="touchline-public-content tl-profile-main">
      {error && <p role="status" className="tl-profile-empty" style={{ color: "var(--tl-color-dim)" }}>Showing last loaded information. <button onClick={() => load(true)}>Retry</button></p>}
      {tab === "Overview" && <section className="tl-profile-card" style={cardStyle}>
        {team && <Link href={`/team/${team.id}?tab=squad`} className="tl-profile-club"><Crest logo={team.logoUrl} size={32} label={team.name} /><span className="flex-1"><strong>{team.name}</strong><small style={{ color: "var(--tl-color-dim)" }}>Current club</small></span><ChevronRight size={18} /></Link>}
        <div className="tl-profile-metrics">{[["Position", player.position], ["Shirt number", player.number], ["Age", age == null ? null : `${age} years`], ["Country", player.country]].map(([label, value]) => <div key={label}><small style={{ color: "var(--tl-color-dim)" }}>{label}</small><strong>{value ?? "Not recorded"}</strong></div>)}</div>
      </section>}
      <section className="tl-profile-card" style={cardStyle}>
        <div className="tl-profile-section-head"><h2>{tab === "Overview" ? "Recorded statistics" : "Match history"}</h2><select aria-label="Filter match history by competition and season" value={season} onChange={(event) => setSeason(event.target.value)} style={{ background: "var(--tl-color-pill)", color: "var(--tl-color-text)", borderColor: "var(--tl-color-divider)" }}><option value="all">All recorded matches</option>{seasons.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}</select></div>
        {tab === "Overview" && <><div className="tl-profile-metrics">{metrics.map(([label, value]) => <div key={label}><strong>{value}</strong><small style={{ color: "var(--tl-color-dim)" }}>{label}</small></div>)}</div></>}
        {tab === "Matches" && (filtered.length ? filtered.map((record, index) => <div key={record.matchId} className="tl-profile-history" style={{ borderColor: "var(--tl-color-divider)" }}><CompetitionFixtureRow match={record.match} teams={teams} t={t} first={index === 0} detail={`${formatMatchDate(record.match.date, { fallback: "Date TBC" })} · ${record.match.compName}`}/><p className="tl-profile-note" style={{ color: "var(--tl-color-dim)" }}>{record.started ? "Started" : record.appeared ? "Played" : "Listed / event recorded"} · {record.goals} G · {record.assists} A</p></div>) : <p className="tl-profile-empty" style={{ color: "var(--tl-color-dim)" }}>No recorded matches for this selection.</p>)}
      </section>
    </main><BottomNav t={t} />
  </div>;
}
