"use client";
import { shootoutPhase } from "@/lib/shootout-phase.mjs";
import { contrastInk } from "@/lib/design-system.mjs";
import { useState } from "react";
import Link from "next/link";
import { Shield } from "lucide-react";
import { liveMinute } from "@/lib/db";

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
      ) : <Shield aria-hidden="true" size={size * 0.56} strokeWidth={1.7} />}
    </span>
  );
}

// Original solid-style navigation icons. The even-odd cutouts remain
// transparent so they work on both light and dark selected surfaces.
export function NavigationIcon({ name }) {
  const paths = {
    Matches: "M3 3h18a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Zm0 5v8h3V8H3Zm15 0v8h3V8h-3ZM11 5v3.1a4 4 0 0 0 0 7.8V19h2v-3.1a4 4 0 0 0 0-7.8V5h-2Zm1 5a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z",
    News: "M5 2h13a2 2 0 0 1 2 2v16a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2Zm2 4v5h9V6H7Zm0 8v2h9v-2H7Zm0 4v2h6v-2H7Z",
    Leagues: "M6 2h12v3h4v3c0 3-2 5-5 5.6a6 6 0 0 1-4 3.3V20h4v2H7v-2h4v-3.1a6 6 0 0 1-4-3.3C4 13 2 11 2 8V5h4V2Zm0 5H4v1c0 1.6 1 2.8 2.5 3.3A12 12 0 0 1 6 7Zm12 0a12 12 0 0 1-.5 4.3C19 10.8 20 9.6 20 8V7h-2Z",
    Following: "M12 1.8l3.1 6.4 7.1 1-5.1 5 1.2 7.1-6.3-3.4-6.3 3.4 1.2-7.1-5.1-5 7.1-1L12 1.8Z",
  };
  return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
    {name === "Search" ? <g fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round"><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></g>
      : <path fill="currentColor" fillRule="evenodd" d={paths[name]} />}
  </svg>;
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
      style={{ "--tl-nav-bg": t.nav, "--tl-nav-border": t.pillBorder, "--tl-nav-text": t.text, "--tl-nav-accent": t.accent, "--tl-nav-active": t.pill }}>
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
    borderRadius: 999,
    fontSize: 10,
    fontWeight: 750,
    lineHeight: 1,
    whiteSpace: "nowrap",
    fontVariantNumeric: "tabular-nums",
  };
  const chip = (label, description, color = t.dim, background = t.chip) => (
    <span className="fixture-status-chip inline-flex items-center justify-center" title={description} aria-label={description} style={{ ...base, fontSize: String(label).length > 5 ? 9 : base.fontSize, padding: String(label).length > 5 ? "0 2px" : base.padding, color, background }}>{label}</span>
  );
  if (m.abandoned) return chip("ABN", "Abandoned");
  const phase = shootoutPhase(m);
  if (phase === "complete") return chip("PEN", "Decided on penalties");
  if (phase === "live") return chip("PEN", "Penalty shootout live", contrastInk(t.green), t.green);
  if (phase === "pending") return chip("PEN", "Awaiting penalties", t.warningText);
  if (m.status === "live" || m.status === "et_live") {
    const minute = liveMinute(m, now);
    return chip(minute, `${m.status === "et_live" ? "Extra time, " : "Live, "}minute ${minute}`, contrastInk(t.green), t.green);
  }
  if (m.status === "ht") return chip("HT", "Half-time", t.warningText);
  if (m.status === "et_ht") return chip("ET HT", "Extra-time half-time", t.warningText);
  if (m.status === "ft") return chip("FT", "Full-time");
  if (m.status === "awarded") return chip("AWD", "Awarded result", t.text);
  if (m.status === "postponed") return chip("PP", "Postponed");
  if (m.status === "cancelled") return chip("CANC", "Cancelled");
  return null;
}
