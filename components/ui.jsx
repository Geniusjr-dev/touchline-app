"use client";
import { shootoutPhase } from "@/lib/shootout-phase.mjs";
import { useState } from "react";
import Link from "next/link";
import { Shield, CalendarDays, Newspaper, Trophy, Star, Search } from "lucide-react";
import { liveMinute } from "@/lib/db";

export function BrandMark() {
  return <span className="tl-brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M7 8h18v5h-7v13h-5V13H7z" fill="currentColor"/><path d="M23 18v8h-3v-8z" fill="currentColor" opacity=".55"/></svg></span>;
}

export function Crest({ logo, size = 26, ring, label = "" }) {
  const [failedLogo, setFailedLogo] = useState("");
  const showLogo = Boolean(logo && failedLogo !== logo);
  return (
    <span className="inline-flex items-center justify-center shrink-0" aria-label={!showLogo && label ? `${label} logo unavailable` : undefined}
      style={{
        width: size,
        height: size,
        borderRadius: showLogo ? 0 : "50%",
        background: showLogo ? "transparent" : "var(--tl-crest-bg)",
        color: "var(--tl-crest-ink)",
        boxShadow: !showLogo ? `${ring ? `0 0 0 1.5px ${ring}, ` : ""}inset 0 0 0 1px rgba(127,127,127,.28)` : "none",
        overflow: "hidden",
      }}>
      {showLogo ? (
        // Supabase public media URLs are administrator-controlled team assets.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={logo} width={size} height={size} alt={label ? `${label} logo` : ""} onError={() => setFailedLogo(logo)} style={{ width: "100%", height: "100%", objectFit: "contain", background: "transparent", filter: "none" }} />
      ) : (label ? <span aria-hidden="true" className="tl-crest-initials" style={{ fontSize: Math.max(11, size * .43) }}>{String(label).trim().split(/\s+/).filter(Boolean).slice(0, 2).map(part => part[0]).join("").toUpperCase()}</span> : <Shield aria-hidden="true" size={size * 0.56} strokeWidth={1.7} />)}
    </span>
  );
}

export function NavigationIcon({ name }) {
  const paths = { Matches: CalendarDays, News: Newspaper, Leagues: Trophy, Following: Star, Search };
  const Icon = paths[name];
  return Icon ? <Icon aria-hidden="true" focusable="false" strokeWidth={2.1} /> : null;
}

export function BottomNav({ t, active = "Matches" }) {
  const items = [
    { label: "Matches", href: "/" },
    { label: "News", href: "/news" },
    { label: "Leagues", href: "/leagues" },
    { label: "Following", href: "/following" },
  ];
  return (
    <nav aria-label="Main navigation" className="touchline-bottom-nav flex items-center z-40 pointer-events-none"
      style={{ "--tl-nav-bg": "var(--tl-color-nav)", "--tl-nav-border": "var(--tl-color-pill-border)", "--tl-nav-text": "var(--tl-color-text)", "--tl-nav-accent": "var(--tl-color-accent)", "--tl-nav-active": "var(--tl-color-pill)" }}>
      <div className="touchline-nav-rail pointer-events-auto">
        {items.map(({ label, href }) => (
          <Link key={label} href={href} aria-current={active === label ? "page" : undefined}
            className="touchline-nav-item">
            <NavigationIcon name={label} />
            <span className="public-nav-label">{label}</span>
          </Link>
        ))}
      </div>
      <Link href="/search" aria-label="Search teams, competitions and players" aria-current={active === "Search" ? "page" : undefined} className="touchline-nav-search pointer-events-auto">
        <NavigationIcon name="Search" />
      </Link>
    </nav>
  );
}

// Compact match-list status. The score and kick-off time have their own column.
export function StatusChip({ m, t, now }) {
  const base = {
    minWidth: 25,
    height: 19,
    padding: "0 3px",
    borderRadius: "var(--tl-radius-control)",
    fontSize: 10,
    fontWeight: 750,
    lineHeight: 1,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  };
  const chip = (label, description, color = t.dim, background = t.chip, live = false) => (
    <span className={`fixture-status-chip inline-flex items-center justify-center${live ? " tl-live-status" : ""}`} title={description} aria-label={description} style={{ ...base, fontSize: String(label).length > 5 ? 9 : base.fontSize, padding: String(label).length > 5 ? "0 2px" : base.padding, color, background }}>{live && <span className="tl-live-dot" aria-hidden="true" />}{label}</span>
  );
  if (m.abandoned) return chip("ABN", "Abandoned");
  const phase = shootoutPhase(m);
  if (phase === "complete") return chip("PEN", "Decided on penalties");
  if (phase === "live") return chip("PEN", "Penalty shootout live", "var(--tl-live-text)", "transparent", true);
  if (phase === "pending") return chip("PEN", "Awaiting penalties", t.warningText);
  if (m.status === "live" || m.status === "et_live") {
    const minute = liveMinute(m, now);
    return chip(`${minute}'`, `${m.status === "et_live" ? "Extra time, " : "Live, "}minute ${minute}`, "var(--tl-live-text)", "transparent", true);
  }
  if (m.status === "ht") return chip("HT", "Half-time", t.warningText);
  if (m.status === "et_ht") return chip("ET HT", "Extra-time half-time", t.warningText);
  if (m.status === "ft") return chip("FT", "Full-time");
  if (m.status === "awarded") return chip("AWD", "Awarded result", t.text);
  if (m.status === "postponed") return chip("PPD", "Postponed");
  if (m.status === "cancelled") return chip("CANC", "Cancelled");
  return null;
}
