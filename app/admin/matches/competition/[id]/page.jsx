"use client";

import { publicMatchStatus, isMatchInProgress } from "@/lib/shootout-phase.mjs";
import { competitionLabel } from "@/lib/competition-name.mjs";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { ArrowLeft, CalendarDays, ChevronRight } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { Crest } from "@/components/ui";
import { adminMatchPath, adminMatchStages, competitionMatchesPath, editionGroups } from "@/lib/admin-match-navigation.mjs";
import { cacheAdminMatch } from "@/lib/matchCache";
import {
  deleteScheduledMatch,
  listCompetitions,
  listAdminTournamentEditions,
  listMatches,
  listMatchScorers,
  listScorers,
  replaceMatchScorer,
} from "@/lib/db";

export default function CompetitionMatchesPage() {
  const params = useParams();
  const competitionId = params.id;
  const editionId = useSearchParams().get("edition");
  const returnPath = competitionMatchesPath(competitionId, editionId);
  const { user, role, activeOrganizationId } = useAuth();
  const [competitions, setCompetitions] = useState([]);
  const [matches, setMatches] = useState([]);
  const [editions, setEditions] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const [scorers, setScorers] = useState([]);
  const [assignments, setAssignments] = useState({});
  const [error, setError] = useState("");

  const load = useCallback(async () => {
    if (!activeOrganizationId) return;
    setError("");
    setLoaded(false);
    try {
      const [nextCompetitions, allMatches] = await Promise.all([
        listCompetitions(activeOrganizationId),
        listMatches(activeOrganizationId, role, user?.id),
      ]);
      const nextMatches = competitionId === "unassigned"
        ? allMatches.filter((match) => !nextCompetitions.some((competition) => competition.id === match.competition_id))
        : allMatches.filter((match) => match.competition_id === competitionId);
      const selected = nextCompetitions.find((item) => item.id === competitionId);
      const nextEditions = selected?.competition_type === "tournament" ? await listAdminTournamentEditions(competitionId) : [];
      setCompetitions(nextCompetitions);
      setMatches(nextMatches);
      setEditions(nextEditions);
      if (role === "admin") {
        const [nextScorers, nextAssignments] = await Promise.all([
          listScorers(activeOrganizationId),
          listMatchScorers(nextMatches.map((match) => match.id)),
        ]);
        setScorers(nextScorers);
        setAssignments(nextAssignments);
      }
    } catch (loadError) {
      setError(loadError.message || "Could not load competition matches.");
    } finally { setLoaded(true); }
  }, [activeOrganizationId, competitionId, role, user]);

  useEffect(() => { load(); }, [load]);

  const competition = useMemo(
    () => competitions.find((item) => item.id === competitionId),
    [competitionId, competitions]
  );
  const competitionName = competitionLabel(competition?.name, competitionId) || (competitionId === "unassigned" ? "Unassigned matches" : "Competition matches");

  const tournament = competition?.competition_type === "tournament";
  const seasons = useMemo(() => editionGroups(editions, matches, competition?.sub || "Unassigned season", role === "admin"), [editions, matches, competition?.sub, role]);
  const selectedSeason = tournament ? seasons.find((season) => season.id === editionId) : null;
  const visibleMatches = tournament ? selectedSeason?.matches || [] : matches;
  const stages = tournament ? adminMatchStages(visibleMatches) : [{ title: "", matches: visibleMatches }];
  const seasonSelection = tournament && !editionId;
  const backPath = tournament && editionId ? competitionMatchesPath(competitionId) : "/admin/matches";

  async function assignScorer(matchId, scorerId) {
    setError("");
    const { error: assignmentError } = await replaceMatchScorer(matchId, scorerId || null);
    if (assignmentError) return setError(assignmentError.message);
    setAssignments((current) => ({ ...current, [matchId]: scorerId ? [scorerId] : [] }));
  }

  async function removeScheduledMatch(match) {
    const homeName = teamName(match.home, "Home team");
    const awayName = teamName(match.away, "Away team");
    if (!window.confirm(`Delete the scheduled match between ${homeName} and ${awayName}?`)) return;
    setError("");
    const { error: deleteError } = await deleteScheduledMatch(match.id);
    if (deleteError) return setError(deleteError.message);
    await load();
  }

  return (
    <div>
      <Link href={backPath} className="inline-flex items-center" style={{ minHeight: 42, gap: 7, color: "var(--admin-dim)", marginBottom: 10 }}>
        <ArrowLeft size={18} /> {tournament && editionId ? "All seasons" : "All competitions"}
      </Link>

      <div style={{ display: "flex", alignItems: "end", justifyContent: "space-between", gap: 16, marginBottom: 20, flexWrap: "wrap" }}>
        <div>
          <h1 style={{ margin: 0 }}>{competitionName}{selectedSeason ? ` ${selectedSeason.label}` : ""}</h1>
          <p style={{ color: "var(--admin-dim)", fontSize: 15, margin: "7px 0 0" }}>
            {seasonSelection ? "Select a season to view and manage its matches." : `${visibleMatches.length} ${visibleMatches.length === 1 ? "match" : "matches"}. Open a match to score it or use its controls to edit a scheduled fixture.`}
          </p>
        </div>
        {role === "admin" && <Link href="/admin/matches" style={primaryButton}>Create another match</Link>}
      </div>

      {error && <div role="alert" style={{ color: "var(--admin-danger)", background: "var(--admin-danger-bg)", border: "1px solid var(--admin-danger)", borderRadius: 12, padding: 13, fontSize: 14, marginBottom: 14 }}>{error}</div>}

      {!loaded ? <div className="touchline-skeleton" style={{ ...card, height: 90 }} /> : seasonSelection ? (
        <div className="admin-competition-grid">
          {seasons.map((season) => <Link key={season.id} href={competitionMatchesPath(competitionId, season.id)} className="admin-competition-card flex items-center" style={{ ...card, gap: 12, color: "var(--admin-text)", textDecoration: "none" }}>
            <CalendarDays size={24} color="var(--admin-accent)" />
            <span style={{ flex: 1, minWidth: 0 }}><strong className="block">{competitionName} {season.label}</strong><span style={{ color: "var(--admin-dim)", fontSize: 13 }}>{season.matches.length} matches · {season.matches.filter((match) => match.status === "scheduled").length} scheduled</span></span>
            <ChevronRight size={20} color="var(--admin-dim)" />
          </Link>)}
          {!seasons.length && <div style={card}>No seasons are available.</div>}
        </div>
      ) : tournament && !selectedSeason ? (
        <div style={card}>This season is not available. <Link href={backPath} style={{ color: "var(--admin-accent)" }}>Select another season</Link></div>
      ) : visibleMatches.length === 0 ? (
        <div style={card}>No matches are available in this {tournament ? "season" : "competition"}.</div>
      ) : (
        <div style={{ display: "grid", gap: 16 }}>
          {stages.map((stage) => <section key={stage.title || "matches"} style={{ display: "grid", gap: 12 }}>
          {stage.title && <h2 className="admin-section-title" style={{ margin: "6px 0 0", fontSize: 15 }}>{stage.title}</h2>}
          {stage.matches.map((match) => {
            const homeName = teamName(match.home, "Home team");
            const awayName = teamName(match.away, "Away team");
            return (
              <article key={match.id} className="admin-match-list-row" style={card}>
                <span style={{ color: statusColor(publicMatchStatus(match)), fontSize: 12, fontWeight: 800, textTransform: "uppercase" }}>{({ pen_pending: "PEN pending", pen_live: "PEN live", pen_complete: "PEN" })[publicMatchStatus(match)] || match.status}</span>
                <div style={{ minWidth: 0 }}>
                  <div className="flex items-center flex-wrap" style={{ gap: 9, fontSize: 15 }}>
                    <span className="inline-flex items-center" style={{ gap: 7 }}><Crest logo={match.home?.logo_url} color={match.home?.color} label={homeName} size={30} ring="var(--admin-divider)" /><span>{homeName}</span></span>
                    <span style={{ color: "var(--admin-dim)" }}>vs</span>
                    <span className="inline-flex items-center" style={{ gap: 7 }}><Crest logo={match.away?.logo_url} color={match.away?.color} label={awayName} size={30} ring="var(--admin-divider)" /><span>{awayName}</span></span>
                  </div>
                  <div className="flex items-center" style={{ gap: 6, color: "var(--admin-dim)", fontSize: 13, marginTop: 8 }}>
                    <CalendarDays size={15} /> {match.match_date} · {match.kickoff || "TBD"}{match.group_number ? ` · Group ${String.fromCharCode(64 + Number(match.group_number))}` : ""}
                  </div>
                </div>
                {role === "admin" ? (
                  <label style={{ display: "grid", gap: 5, color: "var(--admin-dim)", fontSize: 12 }}>
                    Assigned scorer
                    <select value={assignments[match.id]?.[0] || ""} onChange={(event) => assignScorer(match.id, event.target.value)} aria-label={`Scorer for ${homeName} vs ${awayName}`} style={inputStyle}>
                      <option value="">No scorer assigned</option>
                      {scorers.map((scorer) => <option key={scorer.id} value={scorer.id}>{scorer.email}</option>)}
                    </select>
                  </label>
                ) : <span />}
                <div className="flex items-center flex-wrap" style={{ gap: 8 }}>
                  {role === "admin" && match.status === "scheduled" && (
                    <>
                      <Link href={adminMatchPath(match.id, returnPath, true)} style={secondaryButton}>Edit</Link>
                      <button type="button" onClick={() => removeScheduledMatch(match)} style={dangerButton}>Delete</button>
                    </>
                  )}
                  <Link href={adminMatchPath(match.id, returnPath)} onPointerDown={() => cacheAdminMatch(match)} onClick={() => cacheAdminMatch(match)} style={primaryButton}>
                    {isMatchInProgress(match) ? "Score match" : "Open match"}
                  </Link>
                </div>
              </article>
            );
          })}
          </section>)}
        </div>
      )}
    </div>
  );
}

function teamName(team, fallback) {
  return team?.display_name || team?.name || fallback;
}

function statusColor(status) {
  if (["live", "et_live", "pen_live"].includes(status)) return "var(--admin-danger)";
  if (["ft", "awarded", "cancelled", "pen_complete"].includes(status)) return "var(--admin-dim)";
  if (["ht", "et_ht", "postponed", "pen_pending"].includes(status)) return "var(--admin-warning)";
  return "var(--admin-accent)";
}

const card = { background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: 14, padding: 16 };
const inputStyle = { width: "100%", minWidth: 190, padding: "9px 11px", borderRadius: 9, border: "1px solid var(--admin-control-border)", background: "var(--admin-inset)", color: "var(--admin-text)" };
const primaryButton = { minHeight: 42, padding: "0 15px", borderRadius: 9, border: "none", background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", fontWeight: 800, cursor: "pointer", textDecoration: "none", display: "inline-flex", alignItems: "center", justifyContent: "center" };
const secondaryButton = { ...primaryButton, background: "var(--admin-card)", color: "var(--admin-text)", border: "1px solid var(--admin-divider)" };
const dangerButton = { minHeight: 42, padding: "0 13px", borderRadius: 9, border: "1px solid var(--admin-danger)", background: "var(--admin-danger-bg)", color: "var(--admin-danger)", cursor: "pointer" };
