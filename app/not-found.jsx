"use client";
import Link from "next/link";
import { useTheme } from "@/lib/theme";
import { BottomNav } from "@/components/ui";

export default function NotFound() {
  const { t } = useTheme();
  return <div className="touchline-public-shell tl-discovery-shell" style={{ background: t.bg, color: t.text }}>
    <main className="tl-discovery-width" style={{ padding: "48px 16px" }}>
      <section className="tl-discovery-state" style={{ background: t.card, borderColor: t.divider }}>
        <h1 style={{ fontSize: "var(--type-title)", fontWeight: 700 }}>Page not found</h1>
        <p style={{ color: t.dim }}>This page may have moved or is no longer available.</p>
        <Link href="/" className="tl-discovery-cta" style={{ color: t.accent }}>Back to matches</Link>
        <Link href="/search" style={{ color: t.accent }}>Find a team or competition</Link>
      </section>
    </main>
    <BottomNav t={t} active="" />
  </div>;
}
