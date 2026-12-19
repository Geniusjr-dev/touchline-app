"use client";

import Link from "next/link";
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
    return <PortalFrame><div style={{ color: "#F04444", padding: 24, textAlign: "center" }}>This Touchline account has been suspended.</div></PortalFrame>;
  }
  if (accessError) {
    return (
      <PortalFrame>
        <div style={{ width: "min(360px, calc(100% - 32px))", background: "#161719", border: "1px solid #2A2C30", borderRadius: 14, padding: 20, textAlign: "center" }}>
          <div style={{ color: "#FFFFFF", fontSize: 14, fontWeight: 750 }}>Organization access could not be verified.</div>
          <div style={{ color: "#8E939B", fontSize: 12, lineHeight: 1.5, marginTop: 7 }}>Your membership has not been removed. Check the connection and try again.</div>
          <button type="button" onClick={retryAccess} style={{ marginTop: 14, background: "#4FC263", color: "#07130B", border: 0, borderRadius: 9, padding: "9px 14px", fontSize: 13, fontWeight: 800, cursor: "pointer" }}>Try again</button>
        </div>
      </PortalFrame>
    );
  }
  if (!user) return <PortalLoading />;
  if (!activeOrganizationId || !role) {
    return <PortalFrame><div style={{ color: "#8E939B", padding: 24, textAlign: "center" }}>Your account has not been added to a Touchline organization yet. Ask an administrator to grant access.</div></PortalFrame>;
  }
  if (((role === "scorer" && path.startsWith("/admin/teams")) || (role && role !== "admin" && profile?.role !== "team_rep" && (path === "/admin/competitions" || path.startsWith("/admin/competitions/"))))) return <PortalLoading />;

  return (
    <div data-admin-theme data-theme={mode} className="admin-portal" style={{ minHeight: "100vh", background: t.page, color: t.text }}>
      <header className="admin-header" style={{ borderBottom: "1px solid #26282B", background: "#0A0A0A" }}>
        <Link href="/admin" className="admin-brand"><span style={{ color: "#4FC263" }}>⚡</span>Touchline <span style={{ color: "#8E939B" }}>admin</span></Link>
        <nav aria-label="Administration" className="admin-primary-nav">
          {role === "admin" && <AdminTab href="/admin/teams" path={path}>Teams</AdminTab>}
          {role === "admin" && <AdminTab href="/admin/competitions" path={path}>Competitions</AdminTab>}
          <AdminTab href="/admin/matches" path={path}>Matches</AdminTab>
          {showAnalytics && <AdminTab href="/admin/analytics" path={path}>Analytics</AdminTab>}
        </nav>
        <div className="admin-header-actions">
          <button type="button" onClick={toggle} aria-label={`Use ${mode === "dark" ? "light" : "dark"} mode`} style={{ background: t.pill, color: t.text, border: `1px solid ${t.pillBorder}`, borderRadius: 8, padding: "6px 10px", fontSize: 12, cursor: "pointer" }}>{mode === "dark" ? "Light" : "Dark"}</button>
          {memberships.length > 1 && (
            <select
              value={activeOrganizationId}
              onChange={(event) => setActiveOrganization(event.target.value)}
              aria-label="Active organization"
              style={{ background: "#161719", color: "#fff", border: "1px solid #2A2C30", borderRadius: 8, padding: "6px 8px", fontSize: 12 }}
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
            style={{ color: "#8E939B", fontSize: 13 }}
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
            style={{ background: "#161719", color: "#fff", border: "1px solid #2A2C30", borderRadius: 8, padding: "6px 12px", fontSize: 13, cursor: "pointer" }}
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
  return <div data-admin-theme data-theme={mode} style={{ minHeight: "100dvh", background: "var(--tl-loading-bg)", color: t.text, display: "flex", alignItems: "center", justifyContent: "center" }}>{children}</div>;
}

function PortalLoading() {
  const { t } = useTheme();
  return <PortalFrame><div role="status" aria-label="Checking administrator access" style={{ width: "min(320px, calc(100% - 32px))", textAlign: "center", color: t.dim }}><div style={{ height: 8, width: 96, margin: "0 auto", borderRadius: 4, background: "var(--tl-loading-chip)" }} /><span className="sr-only">Checking access</span></div></PortalFrame>;
}

function AdminTab({ href, path, children }) {
  const active = path === href || path.startsWith(`${href}/`);
  return <Link href={href} aria-current={active ? "page" : undefined} className="admin-nav-link" style={{ color: active ? "#4FC263" : "#8E939B", fontWeight: active ? 700 : 500 }}>{children}</Link>;
}
