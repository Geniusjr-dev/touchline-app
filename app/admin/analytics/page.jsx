"use client";
import { useCallback, useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";

const number = (value) => Number(value || 0).toLocaleString("en-GB");
const dateLabel = (value) => new Date(`${value}T12:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
function Ranking({ title, rows, live = false }) {
  return <section className="tl-analytics-card"><h2>{title}</h2>
    {!rows?.length ? <p className="tl-analytics-muted">No visits recorded.</p> : <div className="tl-analytics-table-wrap"><table><thead><tr><th scope="col">Name</th><th scope="col">Visitors</th>{!live && <th scope="col">Views</th>}</tr></thead><tbody>
      {rows.map((row) => <tr key={row.id}><td>{row.name}</td><td>{number(row.visitors)}</td>{!live && <td>{number(row.views)}</td>}</tr>)}
    </tbody></table></div>}
  </section>;
}
export default function AnalyticsPage() {
  const { user, role, memberships } = useAuth();
  const canAccess = Boolean(user && role === "admin" && memberships.some((m) => m.active && m.role === "admin" && m.organization?.slug === "touchline"));
  const [days, setDays] = useState(7);
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refresh, setRefresh] = useState(0);
  const reload = useCallback(() => setRefresh((value) => value + 1), []);
  useEffect(() => {
    if (!canAccess || !supabase) return;
    let cancelled = false;
    let running = false;
    async function fetchReport() {
      if (running) return;
      running = true;
      setBusy(true);
      setError("");
      try {
        const { data, error: rpcError } = await supabase.rpc("touchline_analytics_report", { p_days: days });
        if (rpcError) throw rpcError;
        if (!cancelled) setResult({ userId: user.id, days, data });
      } catch (problem) {
        if (!cancelled) {
          if (problem?.code === "42501") setResult(null);
          setError(problem?.code === "42501" ? "Your account is not authorised to view app-wide analytics." : "Analytics could not load. Check the migration and your connection, then retry.");
        }
      } finally {
        running = false;
        if (!cancelled) setBusy(false);
      }
    }
    fetchReport();
    const timer = window.setInterval(() => { if (document.visibilityState === "visible") fetchReport(); }, 60000);
    return () => { cancelled = true; window.clearInterval(timer); };
  }, [canAccess, user?.id, days, refresh]);
  if (!canAccess) return <div className="tl-analytics-card"><h1>Analytics</h1><p>App-wide analytics is restricted to administrators of the main Touchline organisation.</p></div>;
  const report = result?.userId === user?.id && result?.days === days ? result.data : null;
  const max = Math.max(1, ...(report?.daily || []).map((d) => Number(d.visitors)));
  return <div className="tl-analytics-dashboard">
    <header className="tl-analytics-heading"><div><h1>Analytics</h1><p className="tl-analytics-muted">Public app usage · Ghana time (UTC)</p></div><div className="tl-analytics-controls"><label><span className="sr-only">Reporting period</span><select value={days} onChange={(e) => setDays(Number(e.target.value))}>{[[1,"Today"],[7,"Last 7 days"],[30,"Last 30 days"],[90,"Last 90 days"]].map(([value,label]) => <option key={value} value={value}>{label}</option>)}</select></label><button type="button" onClick={reload} disabled={busy}>{busy ? "Refreshing…" : "Refresh"}</button></div></header>
    {error && <p role="alert" className="tl-analytics-card">{error}</p>}
    {!supabase && <p role="alert">Supabase is not configured.</p>}
    {!report && !error && supabase && <div className="tl-admin-skeleton" role="status" aria-label="Loading analytics"><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /></div>}
    {report && <>
      <div className="tl-analytics-metrics">{[["Unique visitors",report.unique_visitors,"Distinct tracked browsers in this period"],["Page views",report.page_views,"Public page opens"],["Recently active",report.active_visitors,"Tracked browsers seen in the last 5 minutes"],["Returning visitors",report.returning_visitors,"Seen on at least two different days in this period"]].map(([label,value,desc]) => <section key={label} className="tl-analytics-card"><h2>{label}</h2><strong className="tl-analytics-number">{number(value)}</strong><p className="tl-analytics-muted">{desc}</p></section>)}</div>
      <section className="tl-analytics-card"><h2>Daily visitors</h2><p className="tl-analytics-muted">{dateLabel(report.from)} to {dateLabel(report.to)} · Daily totals are not additive across browsers.</p><div className="tl-analytics-bars" aria-label="Daily visitors chart">{report.daily.map((d) => <div key={d.day} title={`${dateLabel(d.day)}: ${number(d.visitors)} visitors`} className="tl-analytics-bar-cell"><div className="tl-analytics-bar" style={{height: `${Math.max(d.visitors ? 3 : 0, 100 * d.visitors / max)}%`}} /></div>)}</div><details><summary>View daily figures</summary><div className="tl-analytics-table-wrap"><table><thead><tr><th scope="col">Date</th><th scope="col">Visitors</th><th scope="col">Views</th></tr></thead><tbody>{report.daily.map((d) => <tr key={d.day}><td>{dateLabel(d.day)}</td><td>{number(d.visitors)}</td><td>{number(d.views)}</td></tr>)}</tbody></table></div></details></section>
      <div className="tl-analytics-grid"><Ranking title="Most viewed competitions" rows={report.competitions}/><Ranking title="Most viewed matches" rows={report.matches}/><Ranking title="Recently active match pages" rows={report.active_matches} live/><section className="tl-analytics-card"><h2>Devices</h2>{report.devices.length ? report.devices.map((d) => <div className="tl-analytics-device" key={d.device}><div><span>{d.device}</span><strong>{number(d.visitors)}</strong></div><div className="tl-analytics-track"><span style={{width:`${100 * d.visitors / Math.max(1,report.unique_visitors)}%`}} /></div></div>) : <p className="tl-analytics-muted">No tracked devices yet.</p>}</section></div>
      <p className="tl-analytics-muted">Collection available since {new Date(report.started_at).toLocaleDateString("en-GB", {timeZone:"UTC"})}. These are estimates of consenting browsers, not individual people. Multiple devices, privacy settings and bots can affect counts. Admin, scorer and team-representative pages are excluded. Activity figures are a five-minute estimate, not exact concurrent viewers. Refreshed every minute while visible.</p>
    </>}
    <p className="tl-analytics-muted">For location, referrers and other traffic details, use <a href="https://vercel.com/dashboard" target="_blank" rel="noreferrer">Vercel Web Analytics</a>. Its visitor definitions may differ.</p>
  </div>;
}
