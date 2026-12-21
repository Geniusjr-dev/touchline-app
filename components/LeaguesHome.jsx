"use client";
import { contrastInk } from "@/lib/design-system.mjs";
/* eslint-disable @next/next/no-img-element */

import CompetitionLink from "@/components/CompetitionLink";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Search, Trophy } from "lucide-react";
import { BottomNav } from "@/components/ui";
import { getLeaguesHome, peekLeaguesHome } from "@/lib/db";
import { supabase } from "@/lib/supabase";
import { watchPublicRefresh } from "@/lib/public-refresh.mjs";
import { useTheme } from "@/lib/theme";

export default function LeaguesHome() {
  const { t } = useTheme();
  const [data, setData] = useState(() => peekLeaguesHome({ allowStale: true }));
  const [loadError, setLoadError] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback((force = false) => {
    getLeaguesHome({ force })
      .then((result) => {
        setData(result);
        setLoadError("");
      })
      .catch(() => setLoadError("Could not load competitions."));
  }, []);

  useEffect(() => {
    let refreshTimer;
    const scheduleRefresh = () => {
      window.clearTimeout(refreshTimer);
      refreshTimer = window.setTimeout(() => load(true), 140);
    };
    load();
    let channel;
    if (supabase) {
      channel = supabase.channel("touchline-leagues")
        .on("postgres_changes", { event: "*", schema: "public", table: "competitions" }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "competition_teams" }, scheduleRefresh)
        .on("postgres_changes", { event: "*", schema: "public", table: "matches" }, scheduleRefresh)
        .subscribe();
    }
    const stopRefresh = supabase ? watchPublicRefresh(scheduleRefresh) : () => {};
    return () => {
      stopRefresh();
      window.clearTimeout(refreshTimer);
      if (channel) supabase.removeChannel(channel);
    };
  }, [load]);

  const competitions = useMemo(() => data?.competitions || [], [data]);
  const visibleCompetitions = useMemo(() => {
    const search = query.trim().toLocaleLowerCase();
    if (!search) return competitions;
    return competitions.filter((competition) => `${competition.name} ${competition.country || ""}`.toLocaleLowerCase().includes(search));
  }, [competitions, query]);
  return (
    <div className="touchline-public-shell" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)", maxWidth: 480, margin: "0 auto", minHeight: "100vh", paddingBottom: 82 }}>
      <header className="touchline-public-header-row" style={{ padding: "22px 16px 10px" }}>
        <h1 style={{ margin: 0, fontSize: 24, lineHeight: 1.1, letterSpacing: -0.4 }}>Leagues</h1>
        <label className="flex items-center rounded-full" style={{ height: 48, marginTop: 16, padding: "0 15px", background: "var(--tl-color-pill)", border: `1px solid var(--tl-color-pill-border)` }}>
          <Search size={20} color={t.dim} />
          <input aria-label="Find competitions" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find competitions" style={{ flex: 1, minWidth: 0, border: 0, outline: 0, background: "transparent", color: "var(--tl-color-text)", padding: "0 10px", fontSize: "var(--type-emphasis)" }} />
        </label>
      </header>

      <main className="touchline-public-content" style={{ paddingTop: 15, paddingBottom: 15 }}>
        {!data && !loadError && <LeagueListShell t={t} />}
        {loadError && (
          <div className="rounded-lg text-center" style={{ background: "var(--tl-color-card)", padding: 24 }}>
            <div style={{ color: "var(--tl-color-text)", fontSize: "var(--type-emphasis)", fontWeight: 700 }}>{loadError}</div>
            <button type="button" onClick={() => load(true)} className="rounded-full" style={{ marginTop: 12, background: "var(--tl-color-accent)", color: contrastInk(t.accent), padding: "9px 16px", fontSize: "var(--type-body)", fontWeight: 800 }}>Try again</button>
          </div>
        )}
        {data && competitions.length === 0 && (
          <div className="rounded-lg text-center" style={{ background: "var(--tl-color-card)", padding: "36px 24px" }}>
            <Trophy size={34} color={t.dim} style={{ margin: "0 auto 12px" }} />
            <div style={{ fontSize: "var(--type-emphasis)", fontWeight: 800 }}>No leagues available</div>
            <div style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-body)", marginTop: 5 }}>Competitions will appear here when available.</div>
          </div>
        )}
        {data && competitions.length > 0 && visibleCompetitions.length === 0 && <div style={{ minHeight: 110 }} />}
        {["league", "tournament"].map((type) => {
          const entries = visibleCompetitions.filter((competition) => competition.competitionType === type);
          if (!entries.length) return null;
          return <section key={type} className="mb-5">
            <h2 className="mb-3 px-1" style={{ fontSize: "var(--type-subheading)" }}>{type === "league" ? "Leagues" : "Tournaments"}</h2>
            {entries.map((competition) => (
          <CompetitionLink
            competitionId={competition.id}
            href={`/league/${competition.id}`}
            key={competition.id}
            className="flex items-center rounded-lg active:opacity-70"
            style={{ minHeight: 66, marginBottom: 9, padding: "10px 15px", background: "var(--tl-color-card)", border: `1px solid var(--tl-color-divider)` }}
          >
            <span className="inline-flex items-center justify-center shrink-0 overflow-hidden" style={{ width: 42, height: 42, background: "transparent" }}>
              {competition.logoUrl
                ? <img src={competition.logoUrl} alt="" style={{ width: 38, height: 38, objectFit: "contain" }} />
                : <Trophy size={28} color={competition.themeColor || t.accent} />}
            </span>
            <span className="min-w-0" style={{ flex: 1, paddingLeft: 15 }}>
              <span className="block truncate" style={{ color: "var(--tl-color-text)", fontSize: "var(--type-emphasis)" }}>{competition.name}</span>
            </span>
            {competition.liveCount > 0 && (
              <span className="inline-flex items-center gap-1" style={{ color: "var(--tl-live-text)", fontSize: "var(--type-badge)", fontWeight: 800, marginRight: 5 }}><span className="tl-live-dot" aria-hidden="true" />LIVE</span>
            )}
          </CompetitionLink>
            ))}
          </section>;
        })}
      </main>

      <BottomNav t={t} active="Leagues" />
    </div>
  );
}

function LeagueListShell({ t }) {
  return <div aria-hidden="true">
    {[0, 1, 2].map((item) => (
      <div key={item} className="flex items-center rounded-lg" style={{ minHeight: 66, marginBottom: 9, padding: "10px 15px", background: "var(--tl-color-card)" }}>
        <span className="rounded-full" style={{ width: 42, height: 42, background: "var(--tl-color-chip)" }} />
        <span style={{ flex: 1, paddingLeft: 12 }}>
          <span className="block rounded-md" style={{ width: 170, height: 14, background: "var(--tl-color-chip)" }} />
        </span>
      </div>
    ))}
  </div>;
}
