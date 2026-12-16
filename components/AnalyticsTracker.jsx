"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Analytics } from "@vercel/analytics/next";
import { ANALYTICS_CHOICE, ANALYTICS_VISITOR, ANALYTICS_CHANGE, analyticsChoice, analyticsDevice, analyticsPath, UUID } from "@/lib/analytics.mjs";

export function readAnalyticsChoice() {
  try { return analyticsChoice(window.localStorage, navigator); } catch { return "denied"; }
}
export function saveAnalyticsChoice(choice) {
  try {
    window.localStorage.setItem(ANALYTICS_CHOICE, choice);
    if (choice !== "allowed") window.localStorage.removeItem(ANALYTICS_VISITOR);
    window.dispatchEvent(new Event(ANALYTICS_CHANGE));
  } catch { /* Storage is unavailable. Analytics remains disabled. */ }
}
export function useAnalyticsChoice() {
  const [choice, setChoice] = useState(undefined);
  useEffect(() => {
    const sync = () => setChoice(readAnalyticsChoice());
    sync();
    window.addEventListener("storage", sync);
    window.addEventListener(ANALYTICS_CHANGE, sync);
    return () => { window.removeEventListener("storage", sync); window.removeEventListener(ANALYTICS_CHANGE, sync); };
  }, []);
  return choice;
}
function visitorId() {
  try {
    let value = window.localStorage.getItem(ANALYTICS_VISITOR);
    if (!value || !UUID.test(value)) {
      value = window.crypto.randomUUID();
      window.localStorage.setItem(ANALYTICS_VISITOR, value);
    }
    return value;
  } catch { return null; }
}
function sendVisit(path, kind) {
  if (readAnalyticsChoice() !== "allowed" || document.visibilityState !== "visible") return;
  const visitor = visitorId();
  if (!visitor) return;
  fetch("/api/analytics/visit", {
    method: "POST", headers: { "Content-Type": "application/json" }, keepalive: true,
    body: JSON.stringify({ path, kind, visitor, device: analyticsDevice(navigator, window.screen.width) }),
  }).catch(() => {}); // Tracking must never interrupt football navigation.
}
function sanitizeVercel(event) {
  if (readAnalyticsChoice() !== "allowed") return null;
  try {
    const url = new URL(event.url, window.location.origin);
    if (url.origin !== window.location.origin || !analyticsPath(url.pathname)) return null;
    url.search = "";
    url.hash = "";
    return { ...event, url: url.href };
  } catch { return null; }
}
export default function AnalyticsTracker() {
  const pathname = usePathname();
  const path = analyticsPath(pathname);
  const choice = useAnalyticsChoice();
  const lastPath = useRef(null);
  useEffect(() => {
    if (!path || choice !== "allowed") { lastPath.current = null; return; }
    const track = () => {
      if (document.visibilityState !== "visible") return;
      const kind = lastPath.current === path ? "heartbeat" : "view";
      lastPath.current = path;
      sendVisit(path, kind);
    };
    track();
    const timer = window.setInterval(track, 120000);
    document.addEventListener("visibilitychange", track);
    window.addEventListener("online", track);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", track); window.removeEventListener("online", track); };
  }, [path, choice]);
  return <>
    {choice === "allowed" && <Analytics beforeSend={sanitizeVercel} />}
    {path && choice === null && <aside className="tl-analytics-notice" aria-label="Optional usage analytics">
      <div><strong>Help improve Touchline</strong><p>Allow optional usage analytics? We count visits using a random browser ID. <Link href="/privacy">Privacy choices</Link></p></div>
      <div className="tl-analytics-actions"><button type="button" onClick={() => saveAnalyticsChoice("denied")}>Not now</button><button type="button" onClick={() => saveAnalyticsChoice("allowed")}>Allow analytics</button></div>
    </aside>}
  </>;
}
