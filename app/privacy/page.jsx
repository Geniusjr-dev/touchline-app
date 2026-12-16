"use client";
import Link from "next/link";
import { useAnalyticsChoice, saveAnalyticsChoice } from "@/components/AnalyticsTracker";
import { privacySignal } from "@/lib/analytics.mjs";
export default function PrivacyPage() {
  const choice = useAnalyticsChoice();
  const blocked = typeof navigator !== "undefined" && choice !== undefined && privacySignal(navigator);
  return <main className="tl-privacy-page">
    <Link href="/">← Matches</Link>
    <h1>Analytics privacy</h1>
    <p>Touchline can collect optional usage statistics to understand how fans use the app. You can use the app without allowing analytics.</p>
    <p>Touchline stores a random browser identifier on your device and a hashed version in its database, together with public page paths, approximate device category, visit counts and recent activity. The analytics table does not store names, email addresses, IP addresses, search terms or location. Records are retained for up to 90 reporting days, with cleanup on subsequent analytics activity.</p>
    <p>We also use Vercel Web Analytics for aggregate traffic and location reports when analytics is allowed. See <a href="https://vercel.com/docs/analytics/privacy-policy" target="_blank" rel="noreferrer">Vercel’s analytics privacy information</a>. Changing your choice stops future optional analytics and removes the stored Touchline browser identifier; it does not erase already collected records.</p>
    <p role="status">Current setting: {choice === undefined ? "Checking" : blocked ? "Off (browser privacy signal)" : choice === "allowed" ? "Allowed" : "Off"}.</p>
    <div className="tl-analytics-actions"><button type="button" onClick={() => saveAnalyticsChoice("denied")}>Turn off analytics</button><button type="button" disabled={blocked} onClick={() => saveAnalyticsChoice("allowed")}>Allow analytics</button></div>
  </main>;
}
