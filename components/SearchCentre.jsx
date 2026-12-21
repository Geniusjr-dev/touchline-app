"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import CompetitionLink from "@/components/CompetitionLink";
import { useRouter } from "next/navigation";
import { ChevronRight, Search, X } from "lucide-react";
import { Crest } from "@/components/ui";
import ProfileAvatar from "@/components/ProfileAvatar";
import { DiscoveryHeader, DiscoveryTabs, DiscoveryState, DiscoverySkeleton } from "@/components/DiscoveryUI";
import { rankSearchRows, searchPattern, searchCompetitionName } from "@/lib/discovery.mjs";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";

const imecId = "013f3c6e-4aa1-486f-a0f9-1d031265655e";

async function searchNames(query, signal) {
  if (!supabase) throw new Error("Search is not connected to the live database.");
  if (query.includes("*")) return [];
  const pattern = searchPattern(query);
  const find = (table, columns, field) => supabase.from(table).select(columns)
    .ilike(field, pattern).order(field).limit(20).abortSignal(signal);
  const teams = "id,name,display_name,short,logo_url";
  const players = "id,team_id,name,display_name,photo_url,team:teams(name,display_name)";
  const competitions = "id,name,logo_url";
  const merge = (results) => [...new Map(results.flatMap((result) => result.data).map((row) => [row.id, row])).values()];
  const requests = await Promise.all([
    find("teams", teams, "name"), find("teams", teams, "display_name"), find("teams", teams, "short"),
    find("players", players, "name"), find("players", players, "display_name"),
    find("competitions", competitions, "name"),
    "bowmarie gala".includes(query.toLowerCase())
      ? supabase.from("competitions").select(competitions).ilike("name", "Bowmarie Community Gala").abortSignal(signal)
      : Promise.resolve({ data: [] }),
    "imec".startsWith(query.toLowerCase())
      ? supabase.from("competitions").select(competitions).eq("id", imecId).abortSignal(signal)
      : Promise.resolve({ data: [] }),
  ]);
  if (requests.some((result) => result.error)) throw new Error("Search could not load.");
  const label = (row) => row.display_name?.trim() || row.name;
  const group = (title, rows) => ({ title, rows: rankSearchRows(rows, query) });
  return [
    group("Teams", merge(requests.slice(0, 3)).map((row) => ({
      id: row.id, name: label(row), aliases: [row.name, row.short], image: row.logo_url, href: `/team/${row.id}`,
    }))),
    group("Competitions", merge(requests.slice(5)).map((row) => ({
      id: row.id, name: searchCompetitionName(row), aliases: [row.name], image: row.logo_url,
      href: `/league/${row.id}`,
    }))),
    group("Players", merge(requests.slice(3, 5)).map((row) => ({
      id: row.id, name: label(row), aliases: [row.name], image: row.photo_url, detail: row.team ? label(row.team) : null,
      href: `/player/${row.id}`,
    }))),
  ].filter(({ rows }) => rows.length);
}

const resultCache = new Map();
let previousQuery = "";
export default function SearchCentre() {
  const router = useRouter();
  const { t } = useTheme();
  const [value, setValue] = useState(() => previousQuery);
  const [result, setResult] = useState(null);
  const [filter, setFilter] = useState("All");
  const [retry, setRetry] = useState(0);
  const query = value.trim();
  useEffect(() => {
    if (!query) return;
    const request = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const cached = resultCache.get(query.toLowerCase());
        const groups = cached && Date.now() - cached.at < 45000 ? cached.groups : await searchNames(query, request.signal);
        if (!request.signal.aborted) {
          resultCache.set(query.toLowerCase(), { groups, at: Date.now() });
          if (resultCache.size > 24) resultCache.delete(resultCache.keys().next().value);
          setResult({ query, groups });
        }
      } catch { if (!request.signal.aborted) setResult({ query, error: true }); }
    }, 160);
    return () => { clearTimeout(timer); request.abort(); };
  }, [query, retry]);
  const current = result?.query === query ? result : null;
  const groups = (current?.groups || []).filter((group) => filter === "All" || group.title === filter);
  const update = (text) => { previousQuery = text; setValue(text); setResult(null); };
  return <div className="touchline-public-shell tl-discovery-shell" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
    <DiscoveryHeader title="Search" t={t} back={() => window.history.length > 1 ? router.back() : router.push("/")}/>
    <main className="tl-discovery-width tl-discovery-main">
      <div role="search" className="tl-discovery-search" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }}>
        <Search size={20} aria-hidden="true" style={{ color: "var(--tl-color-dim)" }}/>
        <input autoFocus type="search" inputMode="search" maxLength={80} aria-label="Search teams, competitions and players" placeholder="Teams, competitions, players" value={value} onChange={(event) => update(event.target.value)} style={{ color: "var(--tl-color-text)" }}/>
        {value && <button type="button" className="tl-discovery-icon" aria-label="Clear search" onClick={() => update("")}><X size={19}/></button>}
      </div>
      <DiscoveryTabs items={["All", "Teams", "Competitions", "Players"]} value={filter} setValue={setFilter} t={t} label="Search categories"/>
      {!query && <DiscoveryState t={t}>Find a team, competition or player.</DiscoveryState>}
      {query && !current && <DiscoverySkeleton t={t}/>}
      {current?.error && <DiscoveryState t={t} retry={() => { setResult(null); setRetry((v) => v + 1); }}>Search is unavailable right now.</DiscoveryState>}
      {current && !current.error && !groups.length && <DiscoveryState t={t}>No matching results.</DiscoveryState>}
      {groups.map(({ title, rows }) => <section key={title} className="tl-discovery-card" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }}>
        <h2 className="tl-discovery-section-title">{title}</h2>
        {rows.map((row) => {
          const isCompetition = title === "Competitions";
          const ResultLink = isCompetition ? CompetitionLink : Link;
          return <ResultLink key={row.id} {...(isCompetition ? { competitionId: row.id } : {})} href={row.href} className="tl-discovery-result tl-discovery-result-link" style={{ borderColor: "var(--tl-color-divider)" }}>
            {title === "Players" ? <ProfileAvatar src={row.image} size={36}/> : <Crest size={32} logo={row.image} label={row.name} ring={t.divider}/>}
            <span><strong>{row.name}</strong>{row.detail && <small style={{ color: "var(--tl-color-dim)" }}>{row.detail}</small>}</span><ChevronRight size={16} style={{ color: "var(--tl-color-dim)" }}/>
          </ResultLink>;
        })}
      </section>)}
    </main>
  </div>;
}
