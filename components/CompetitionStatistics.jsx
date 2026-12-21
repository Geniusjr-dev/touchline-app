"use client";
/* eslint-disable @next/next/no-img-element */
import { useState } from "react";
import Link from "next/link";
import { ChevronDown, ChevronLeft } from "lucide-react";
import { BottomNav, Crest } from "@/components/ui";
import ProfileAvatar from "@/components/ProfileAvatar";
import { contrastInk } from "@/lib/design-system.mjs";

export function PlayerStatistics({ records, t, competition, seasons, seasonId, themeColor, onSeasonChange }) {
  const [selected, setSelected] = useState(null);
  const enriched = records.map((record) => ({ ...record, goalContributions: record.goals + record.assists }));
  const sections = [
    { title: "Top stats", cards: [["Top scorer", "goals", "#D81018"], ["Assists", "assists", "#64A9DD"], ["Goals + Assists", "goalContributions", "#D81018"], ["Penalty goals", "penaltyGoals", "#D81018"], ["Appearances", "appearances", "#16834C"]] },
    { title: "Goalkeeping", cards: [["Clean sheets", "cleanSheets", "#F29B05"]] },
    { title: "Discipline", cards: [["Yellow cards", "yellowCards", "#D91C3D"], ["Red cards", "redCards", "#8D115F"]] },
  ];
  return <>
    <div style={{ padding: "2px 8px 8px" }}>{sections.map((section) => (
      <StatSection key={section.title} title={section.title} t={t}>
        {section.cards.map(([title, key, accent]) => {
          const rankedRecords = rank(enriched.filter((record) => Number(record[key]) > 0), key);
          return <RankingCard key={key} title={title} records={rankedRecords} valueKey={key} accent={accent} kind="player" t={t} onOpen={() => setSelected({ title, direction: "desc", valueKey: key, accent, kind: "player" })} />;
        })}
      </StatSection>
    ))}</div>
    {selected && <StatRankingSheet {...selected} records={rank(enriched.filter(record => Number(record[selected.valueKey]) > 0), selected.valueKey)} t={t} competition={competition} seasons={seasons} seasonId={seasonId} themeColor={themeColor} onSeasonChange={(value) => { setSelected(null); onSeasonChange(value); }} onClose={() => setSelected(null)} />}
  </>;
}

export function TeamStatistics({ records, t, competition, seasons, seasonId, themeColor, onSeasonChange }) {
  const [selected, setSelected] = useState(null);
  const sections = [
    { title: "Top stats", cards: [["Goals per match", "goalsPerMatch", "Goals", "desc"], ["Goals conceded per match", "concededPerMatch", "Conceded", "asc"], ["Average possession", "averagePossession", "Possession", "desc", "%"]] },
    { title: "Attack", cards: [["Total goals", "goals", "Goals", "desc"], ["Shots per match", "shotsPerMatch", "Shots", "desc"], ["Shots on target per match", "shotsOnTargetPerMatch", "On target", "desc"], ["Corners per match", "cornersPerMatch", "Corners", "desc"], ["Penalties scored", "penaltyGoals", "Penalties", "desc"], ["Set piece goals", "setPieceGoals", "Set pieces", "desc"]] },
    { title: "Defence", cards: [["Clean sheets", "cleanSheets", "Clean sheets", "desc"]] },
    { title: "Discipline", cards: [["Fouls per match", "foulsPerMatch", "Fouls", "desc"], ["Yellow cards", "yellowCards", "Yellow cards", "desc"], ["Red cards", "redCards", "Red cards", "desc"]] },
  ];
  return <>
    <div style={{ padding: "2px 8px 8px" }}>{sections.map((section) => (
      <StatSection key={section.title} title={section.title} t={t}>
        {section.cards.map(([title, key, , direction, suffix]) => {
          const needsRecordedStatistics = ["averagePossession", "shotsPerMatch", "shotsOnTargetPerMatch", "cornersPerMatch", "foulsPerMatch"].includes(key);
          const rankedRecords = rank(records.filter((record) => record.played > 0 && (!needsRecordedStatistics || record.statMatches > 0)), key, direction);
          return <RankingCard key={key} title={title} records={rankedRecords} valueKey={key} suffix={suffix} accent={t.blue} kind="team" t={t} onOpen={() => setSelected({ title, direction, valueKey: key, suffix, accent: t.blue, kind: "team" })} />;
        })}
      </StatSection>
    ))}</div>
    {selected && <StatRankingSheet {...selected} records={rank(records.filter(record => record.played > 0 && (!["averagePossession", "shotsPerMatch", "shotsOnTargetPerMatch", "cornersPerMatch", "foulsPerMatch"].includes(selected.valueKey) || record.statMatches > 0)), selected.valueKey, selected.direction)} t={t} competition={competition} seasons={seasons} seasonId={seasonId} themeColor={themeColor} onSeasonChange={(value) => { setSelected(null); onSeasonChange(value); }} onClose={() => setSelected(null)} />}
  </>;
}

function StatSection({ title, t, children }) {
  return <section style={{ marginTop: 18 }}><h2 style={{ fontSize: "var(--type-subheading)", margin: "0 8px 11px" }}>{title}</h2><div className="grid gap-3" style={{ gridTemplateColumns: "minmax(0, 1fr)" }}>{children}</div></section>;
}

function RankingCard({ title, records, valueKey, suffix = "", accent, kind, t, onOpen }) {
  const visible = records.slice(0, 3);
  return (
    <button type="button" onClick={onOpen} className="block w-full rounded-lg overflow-hidden text-left active:opacity-75" style={{ background: "var(--tl-color-card)", border: `1px solid var(--tl-color-divider)`, minHeight: visible.length ? 174 : 56, paddingBottom: visible.length ? 7 : 0 }} aria-label={`View all ${title.toLowerCase()}`}>
      <div className="flex items-center justify-between" style={{ padding: "13px 16px 10px" }}>
        <h3 style={{ fontSize: "var(--type-emphasis)", margin: 0 }}>{title}</h3>
        <span style={{ color: "var(--tl-color-faint)", fontSize: "var(--type-title)", lineHeight: 1 }}>›</span>
      </div>
      {visible.map((record, index) => (
        <div key={record.id} className="flex items-center gap-3" style={{ minHeight: 43, padding: "4px 16px" }}>
          {kind === "player" ? <span className="relative shrink-0"><PlayerPhoto player={record} size={35} t={t} />{record.team && <span className="absolute" style={{ right: -5, bottom: -2 }}><Crest color={record.team.color} logo={record.team.logoUrl} label={record.team.name} size={15} ring={t.card} /></span>}</span> : <Crest color={record.color} logo={record.logoUrl} label={record.name} size={35} ring={t.divider} />}
          <span className="min-w-0" style={{ flex: 1 }}>
            <span className="block truncate" style={{ fontSize: "var(--type-body)" }}>{record.name}</span>
          </span>
          <span className={index === 0 ? "rounded-full" : ""} style={{ minWidth: 40, textAlign: "center", background: index === 0 ? accent : "transparent", color: index === 0 ? contrastInk(accent) : "var(--tl-color-text)", padding: index === 0 ? "5px 8px" : "5px 2px", fontSize: "var(--type-body)" }}>{formatMetric(record[valueKey], valueKey)}{suffix}</span>
        </div>
      ))}
    </button>
  );
}

function StatRankingSheet({ title, records, valueKey, suffix = "", kind, t, competition, seasons, seasonId, themeColor, onSeasonChange, onClose }) {
  const [positionFilter, setPositionFilter] = useState("all");
  const positionOptions = [["all", "All"], ["goalkeeper", "Goalkeeper"], ["defender", "Defender"], ["midfielder", "Midfielder"], ["forward", "Forward"]];
  const visibleRecords = kind === "player" && positionFilter !== "all"
    ? records.filter((record) => record.positionGroup === positionFilter)
    : records;
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className="touchline-public-shell fixed inset-0 overflow-y-auto" style={{ zIndex: 70, maxWidth: 480, margin: "0 auto", paddingBottom: 82, background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
      <header style={{ minHeight: 132, background: themeColor, color: "#FFFFFF" }}>
        <div className="relative flex items-center justify-center px-14" style={{ height: 68 }}>
          <button type="button" onClick={onClose} aria-label="Back to statistics" className="absolute left-3 flex items-center justify-center rounded-full" style={heroButton}>
            <ChevronLeft size={21} color="#FFFFFF" />
          </button>
          <h2 className="truncate" style={{ margin: 0, maxWidth: "100%", fontSize: "var(--type-subheading)" }}>{competition.name}</h2>
        </div>
        <div className="flex justify-center" style={{ paddingBottom: 18 }}>
          <select aria-label="Season" value={seasonId} onChange={(event) => onSeasonChange(event.target.value)} style={{ ...heroPill, width: 116, background: "rgba(0,0,0,0.18)" }}>
            {seasons.map((season) => <option key={season.id} value={season.id}>{season.label}</option>)}
          </select>
        </div>
      </header>

      <div className="flex items-center justify-between px-4" style={{ minHeight: 52, background: "var(--tl-color-card)", borderBottom: `1px solid var(--tl-color-divider)` }}>
        <h3 style={{ margin: 0, fontSize: "var(--type-subheading)" }}>{title}</h3>
        <ChevronDown size={19} color={t.text} />
      </div>

      {kind === "player" && (
        <div className="flex gap-2 overflow-x-auto no-scrollbar" style={{ padding: "10px 12px", background: "var(--tl-color-card)", borderBottom: `1px solid var(--tl-color-divider)` }}>
          {positionOptions.map(([value, label]) => (
            <button key={value} type="button" onClick={() => setPositionFilter(value)} className="shrink-0 rounded-full" style={{ minHeight: 34, padding: "0 14px", border: `1px solid ${positionFilter === value ? "var(--tl-color-text)" : "var(--tl-color-pill-border)"}`, background: positionFilter === value ? "var(--tl-color-text)" : "var(--tl-color-card)", color: positionFilter === value ? "var(--tl-color-bg)" : "var(--tl-color-text)", fontSize: "var(--type-label)" }}>
              {label}
            </button>
          ))}
        </div>
      )}

      <div className="mx-2 my-3 rounded-lg overflow-hidden" style={{ background: "var(--tl-color-card)" }}>
        {visibleRecords.length === 0 && <p className="p-4 text-center" style={{ color: "var(--tl-color-dim)" }}>No stats recorded.</p>}
        {visibleRecords.map((record, index) => (
          <Link href={`/${kind === "player" ? "player" : "team"}/${record.id}`} key={record.id} className="flex items-center gap-3" style={{ minHeight: 70, padding: "8px 14px", borderTop: index ? `1px solid var(--tl-color-divider)` : "none" }}>
            <span className="shrink-0" style={{ width: 22, color: "var(--tl-color-text)", textAlign: "center", fontSize: "var(--type-body)" }}>{index + 1}</span>
            {kind === "player" ? <span className="relative shrink-0"><PlayerPhoto player={record} size={42} t={t} />{record.team && <span className="absolute" style={{ right: -5, bottom: -2 }}><Crest color={record.team.color} logo={record.team.logoUrl} label={record.team.name} size={17} ring={t.card} /></span>}</span> : <Crest color={record.color} logo={record.logoUrl} label={record.name} size={42} ring={t.divider} />}
            <span className="min-w-0" style={{ flex: 1 }}>
              <span className="block truncate" style={{ fontSize: "var(--type-emphasis)" }}>{record.name}</span>
              <span className="block truncate" style={{ color: "var(--tl-color-dim)", fontSize: "var(--type-label)", marginTop: 3 }}>{rankingDetail(record, valueKey, kind)}</span>
            </span>
            <span style={{ minWidth: 48, textAlign: "right", color: "var(--tl-color-text)", fontSize: "var(--type-emphasis)" }}>{formatMetric(record[valueKey], valueKey)}{suffix}</span>
          </Link>
        ))}
      </div>
      <BottomNav t={t} active="Leagues" />
    </div>
  );
}

function rankingDetail(record, valueKey, kind) {
  if (kind === "player") {
    if (valueKey === "goals") return `Penalty goals: ${record.penaltyGoals || 0}`;
    if (valueKey === "goalContributions") return `Goals: ${record.goals || 0}  Assists: ${record.assists || 0}`;
    return `Appearances: ${record.appearances || 0}`;
  }
  if (valueKey === "goalsPerMatch" || valueKey === "goals") return `Total goals scored: ${record.goals || 0}`;
  if (valueKey === "concededPerMatch") return `Total goals conceded: ${record.conceded || 0}`;
  if (["averagePossession", "shotsPerMatch", "shotsOnTargetPerMatch", "cornersPerMatch", "foulsPerMatch"].includes(valueKey)) return `Matches recorded: ${record.statMatches || 0}`;
  return `Matches played: ${record.played || 0}`;
}

export function PlayerPhoto({ player, size, t, light = false }) {
  if (!player.photoUrl && !light) return <ProfileAvatar size={size} />;
  const initials = player.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();
  return <span className="inline-flex items-center justify-center rounded-full shrink-0 overflow-hidden" style={{ width: size, height: size, background: light ? "rgba(255,255,255,0.9)" : "var(--tl-color-chip)", color: light ? "#173227" : "var(--tl-color-text)", border: `1px solid ${light ? "rgba(255,255,255,0.72)" : "var(--tl-color-divider)"}`, fontSize: size * 0.28, fontWeight: 900 }}>{player.photoUrl ? <img src={player.photoUrl} alt="" style={{ width: "100%", height: "100%", objectFit: "cover" }} /> : initials}</span>;
}

function rank(records, key, direction = "desc") {
  return [...records].sort((left, right) => direction === "asc" ? Number(left[key]) - Number(right[key]) || left.name.localeCompare(right.name) : Number(right[key]) - Number(left[key]) || left.name.localeCompare(right.name));
}

function formatMetric(value, valueKey = "") {
  const number = Number(value) || 0;
  if (["goalsPerMatch", "concededPerMatch"].includes(valueKey)) return number.toFixed(2);
  if (["averagePossession", "shotsPerMatch", "shotsOnTargetPerMatch", "cornersPerMatch", "foulsPerMatch"].includes(valueKey)) return number.toFixed(1);
  return Number.isInteger(number) ? String(number) : number.toFixed(1);
}

const heroButton = { width: 40, height: 40, background: "rgba(255,255,255,0.13)", border: "1px solid rgba(255,255,255,0.2)", color: "#FFFFFF" };
const heroPill = { height: 40, borderRadius: 999, border: "1px solid rgba(255,255,255,0.2)", background: "rgba(255,255,255,0.13)", color: "#FFFFFF", padding: "0 10px", fontSize: "var(--type-caption)", outline: "none" };
