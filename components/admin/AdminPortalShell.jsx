"use client";

import Link from "next/link";
import { BrandMark } from "@/components/ui";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useAuth } from "@/components/AuthProvider";
import { useTheme } from "@/lib/theme";

const returnPathKey = "touchline-admin-return-path";
const returnVisibleKey = "touchline-admin-return-visible";

export default function AdminPortalShell({ children }) {
  const { mode, t, toggle } = useTheme();
  const {
    user,
    profile,
    memberships,
    activeOrganizationId,
    role,
    loading,
    accessError,
    signOut,
    setActiveOrganization,
    retryAccess,
  } = useAuth();
  const router = useRouter();
  const path = usePathname();
  const isLogin = path === "/admin/login";
  const showAnalytics = role === "admin" && memberships.some((m) => m.active && m.role === "admin" && m.organization?.slug === "touchline");

  useEffect(() => {
    if (!loading && profile?.role === "team_rep") router.replace("/team-rep");
    if (!loading && !accessError && !user && !isLogin) router.replace("/admin/login");
    if (!loading && user && ((role === "scorer" && path.startsWith("/admin/teams")) || (role && role !== "admin" && profile?.role !== "team_rep" && (path === "/admin/competitions" || path.startsWith("/admin/competitions/"))))) router.replace("/admin/matches");
  }, [loading, user, role, profile?.role, path, isLogin, router, accessError]);

  useEffect(() => {
    if (loading || !user || isLogin || !activeOrganizationId || !role) return;

    try {
      window.sessionStorage.setItem(returnPathKey, path);
      window.sessionStorage.setItem(returnVisibleKey, "1");
    } catch {
      // Admin access remains protected even when browser storage is unavailable.
    }
  }, [loading, user, isLogin, activeOrganizationId, role, path]);

  if (!loading && profile?.role === "team_rep") return <PortalLoading />;
  if (isLogin) return children;
  if (loading) return <PortalLoading />;
  if (profile?.status === "suspended") {
    return <PortalFrame><div style={{ color: "var(--tl-color-red)", padding: 24, textAlign: "center" }}>This Touchline account has been suspended.</div></PortalFrame>;
  }
  if (accessError) {
    return (
      <PortalFrame>
        <div style={{ width: "min(360px, calc(100% - 32px))", background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: "var(--tl-radius-card)", padding: 20, textAlign: "center" }}>
          <div style={{ color: "var(--admin-text)", fontSize: 14, fontWeight: 750 }}>Could not verify organisation access.</div>
          <div style={{ color: "var(--admin-dim)", fontSize: 12, lineHeight: 1.5, marginTop: 7 }}>Check your connection and try again.</div>
          <button type="button" onClick={retryAccess} style={{ marginTop: 14, background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", border: 0, borderRadius: "var(--tl-radius-control)", padding: "9px 14px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Try again</button>
        </div>
      </PortalFrame>
    );
  }
  if (!user) return <PortalLoading />;
  if (!activeOrganizationId || !role) {
    return <PortalFrame><div style={{ color: "var(--admin-dim)", padding: 24, textAlign: "center" }}>Your account has not been added to a Touchline organization yet. Ask an administrator to grant access.</div></PortalFrame>;
  }
  if (((role === "scorer" && path.startsWith("/admin/teams")) || (role && role !== "admin" && profile?.role !== "team_rep" && (path === "/admin/competitions" || path.startsWith("/admin/competitions/"))))) return <PortalLoading />;

  return (
    <div data-admin-theme data-theme={mode} className="admin-portal" style={{ minHeight: "100vh", background: "var(--tl-color-page)", color: "var(--tl-color-text)" }}>
      <header className="admin-header" style={{ borderBottom: "1px solid var(--admin-divider)", background: "var(--admin-inset)" }}>
        <Link href="/admin" className="admin-brand"><BrandMark />Touchline <span style={{ color: "var(--admin-dim)" }}>admin</span></Link>
        <nav aria-label="Administration" className="admin-primary-nav">
          {role === "admin" && <AdminTab href="/admin/teams" path={path}>Teams</AdminTab>}
          {role === "admin" && <AdminTab href="/admin/competitions" path={path}>Competitions</AdminTab>}
          <AdminTab href="/admin/matches" path={path}>Matches</AdminTab>
          {showAnalytics && <AdminTab href="/admin/analytics" path={path}>Analytics</AdminTab>}
        </nav>
        <div className="admin-header-actions">
          <button type="button" onClick={toggle} aria-label={`Use ${mode === "dark" ? "light" : "dark"} mode`} style={{ background: "var(--tl-color-pill)", color: "var(--tl-color-text)", border: `1px solid var(--tl-color-pill-border)`, borderRadius: 8, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>{mode === "dark" ? "Light" : "Dark"}</button>
          {memberships.length > 1 && (
            <select
              value={activeOrganizationId}
              onChange={(event) => setActiveOrganization(event.target.value)}
              aria-label="Active organization"
              style={{ background: "var(--admin-card)", color: "var(--admin-text)", border: "1px solid var(--admin-divider)", borderRadius: 8, padding: "6px 8px", fontSize: 12 }}
            >
              {memberships.map((membership) => (
                <option key={membership.organization_id} value={membership.organization_id}>{membership.organization?.name || "Organization"}</option>
              ))}
            </select>
          )}
          <Link
            href="/"
            onClick={() => {
              try {
                window.sessionStorage.setItem(returnPathKey, path);
                window.sessionStorage.setItem(returnVisibleKey, "1");
              } catch {
                // The return button will use the admin dashboard when storage is unavailable.
              }
            }}
            style={{ color: "var(--admin-dim)", fontSize: 13 }}
          >
            Public site
          </Link>
          <button
            type="button"
            onClick={async () => {
              try {
                window.sessionStorage.removeItem(returnPathKey);
                window.sessionStorage.removeItem(returnVisibleKey);
              } catch {
                // Signing out still continues when browser storage is unavailable.
              }
              await signOut();
              router.replace("/admin/login");
            }}
            style={{ background: "var(--admin-card)", color: "var(--admin-text)", border: "1px solid var(--admin-divider)", borderRadius: 8, padding: "6px 12px", fontSize: 13, cursor: "pointer" }}
          >
            Sign out
          </button>
        </div>
      </header>
      <main className="admin-main">{children}</main>
    </div>
  );
}

function PortalFrame({ children }) {
  const { t, mode } = useTheme();
  return <div data-admin-theme data-theme={mode} style={{ minHeight: "100dvh", background: "var(--tl-loading-bg)", color: "var(--tl-color-text)", display: "flex", alignItems: "center", justifyContent: "center" }}>{children}</div>;
}

function PortalLoading() {
  const { t } = useTheme();
  return <PortalFrame><div role="status" aria-label="Checking administrator access" style={{ width: "min(320px, calc(100% - 32px))", textAlign: "center", color: "var(--tl-color-dim)" }}><div className="tl-admin-skeleton" aria-hidden="true"><span /><span /><span /></div><span className="sr-only">Checking access</span></div></PortalFrame>;
}

function AdminTab({ href, path, children }) {
  const active = path === href || path.startsWith(`${href}/`);
  return <Link href={href} aria-current={active ? "page" : undefined} className="admin-nav-link" style={{ color: active ? "var(--admin-accent)" : "var(--admin-dim)", fontWeight: active ? 700 : 500 }}>{children}</Link>;
}
