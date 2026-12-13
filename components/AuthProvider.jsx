"use client";
import { createContext, useContext, useEffect, useState } from "react";
import { usePathname } from "next/navigation";
import { supabase } from "@/lib/supabase";
import { getMyAccess } from "@/lib/db";
import { initialSession, sessionForUser, currentAccess, isProtectedArea, withAuthDeadline } from "@/lib/auth-navigation.mjs";

const AuthCtx = createContext({
  user: null, profile: null, memberships: [], activeOrganizationId: null,
  role: null, loading: true, accessError: "", signIn: async () => {},
  signOut: async () => {}, setActiveOrganization: () => {}, retryAccess: () => {},
});
const wait = (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds));

export function AuthProvider({ children }) {
  const protectedArea = isProtectedArea(usePathname());
  const [session, setSession] = useState(initialSession);
  const [access, setAccess] = useState(null);
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [accessAttempt, setAccessAttempt] = useState(0);
  const userId = session.user?.id || null;
  const identity = session.identity;

  useEffect(() => {
    if (!supabase) { setSession((previous) => sessionForUser(previous, null)); return; }
    let alive = true;
    let eventSeen = false;
    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!alive) return;
      eventSeen = true;
      // This callback must stay synchronous. Supabase may hold an auth lock.
      setSession((previous) => sessionForUser(previous, nextSession?.user));
    });
    withAuthDeadline(supabase.auth.getSession()).then(({ data, error }) => {
      if (!alive || eventSeen) return;
      if (error) throw error;
      setSession((previous) => sessionForUser(previous, data.session?.user));
    }).catch((error) => {
      if (!alive || eventSeen) return;
      setSession((previous) => ({ ...sessionForUser(previous, null), error: error?.message || "Could not check your session." }));
    });
    return () => { alive = false; sub.subscription.unsubscribe(); };
  }, [sessionAttempt]);

  useEffect(() => {
    let alive = true;
    if (!userId) { setAccess(null); return; }
    // Public screens never wait for an organization access request. Returning
    // to a portal rechecks permissions without clearing the verified same-user UI.
    if (!protectedArea) return;
    async function resolveAccess() {
      let lastError;
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          const { profile, memberships } = await withAuthDeadline(getMyAccess(userId));
          if (!alive) return;
          let saved = null;
          try { saved = window.localStorage.getItem("touchline-active-organization"); } catch {}
          setAccess((previous) => {
            const selected = previous?.identity === identity ? previous.activeOrganizationId || saved : saved;
            return { identity, profile, memberships, activeOrganizationId: memberships.some((m) => m.organization_id === selected) ? selected : memberships[0]?.organization_id || null, error: "" };
          });
          return;
        } catch (error) {
          lastError = error;
          if (!alive) return;
          if (attempt === 0) await wait(350);
        }
      }
      if (alive) setAccess({ identity, profile: null, memberships: [], activeOrganizationId: null, error: lastError?.message || "Touchline could not verify your organization access." });
    }
    resolveAccess();
    return () => { alive = false; };
  }, [userId, identity, protectedArea, accessAttempt]);

  // Permission changes are checked on returning to the browser as well as
  // entering a protected route. A token refresh alone never tears down the UI.
  useEffect(() => {
    if (!protectedArea || !userId) return;
    const refresh = () => { if (document.visibilityState === "visible") setAccessAttempt((n) => n + 1); };
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("online", refresh);
    return () => { document.removeEventListener("visibilitychange", refresh); window.removeEventListener("online", refresh); };
  }, [protectedArea, userId]);

  const verified = currentAccess(session, access);
  const memberships = verified?.memberships || [];
  const activeOrganizationId = verified?.activeOrganizationId || null;
  const profile = verified?.profile || null;
  const activeMembership = memberships.find((m) => m.organization_id === activeOrganizationId);
  const signIn = async (email, password) => {
    if (!supabase) return { error: { message: "Supabase not configured" } };
    const result = await supabase.auth.signInWithPassword({ email, password });
    if (!result.error) setAccessAttempt((n) => n + 1);
    return result;
  };
  const signOut = async () => { if (supabase) await supabase.auth.signOut(); };
  const setActiveOrganization = (organizationId) => {
    if (!memberships.some((m) => m.organization_id === organizationId)) return;
    try { window.localStorage.setItem("touchline-active-organization", organizationId); } catch {}
    setAccess((previous) => previous?.identity === identity ? { ...previous, activeOrganizationId: organizationId } : previous);
  };
  const retryAccess = () => {
    if (session.error) {
      setSession((previous) => ({ ...previous, loading: true, error: "" }));
      setSessionAttempt((n) => n + 1);
    } else {
      if (verified?.error) setAccess(null);
      setAccessAttempt((n) => n + 1);
    }
  };

  return <AuthCtx.Provider value={{
    user: session.user, profile, memberships, activeOrganizationId,
    role: activeMembership?.role || profile?.role || null,
    loading: session.loading || Boolean(userId && !verified),
    accessError: session.error || verified?.error || "",
    signIn, signOut, setActiveOrganization, retryAccess,
  }}>{children}</AuthCtx.Provider>;
}
export const useAuth = () => useContext(AuthCtx);
