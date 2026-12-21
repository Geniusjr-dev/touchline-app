"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ArrowLeft, ChevronRight, Plus, Search } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { competitionLabel } from "@/lib/competition-name.mjs";
import {
  addCompetition,
  deleteCompetition,
  listCompetitions,
  listCompetitionTeams,
  listTeams,
  removeCompetitionTeam,
  setCompetitionTeam,
  updateCompetition,
} from "@/lib/db";
import AdminColourPicker from "@/components/admin/AdminColourPicker";
import KnockoutProgressionEditor from "@/components/admin/KnockoutProgressionEditor";
import { Crest } from "@/components/ui";
import styles from "./CompetitionAdminWorkspace.module.css";

const groupName = (number) => `Group ${String.fromCharCode(64 + Number(number))}`;
const formatName = (format) => ({ tournament: "Tournament", league: "League", friendly: "Friendly" }[format] || "Tournament");
const competitionName = (competition) => competitionLabel(competition.name, competition.id) || competition.name;
const groupNumbers = (count) => Array.from({ length: Number(count) || 0 }, (_, index) => index + 1);

function initialFields(competition) {
  return {
    name: competition?.name || "",
    sub: competition?.sub || "",
    format: competition?.competition_type || (competition ? "tournament" : "friendly"),
    duration: String(competition?.match_duration_minutes || 90),
    country: competition?.country || "Ghana",
    logoUrl: competition?.logo_url || "",
    themeColor: competition?.theme_color || "#4B125F",
    groupCount: String(competition?.group_count || 4),
    teamsPerGroup: String(competition?.teams_per_group || 4),
    quickPlayers: Boolean(competition?.allow_event_players),
  };
}

function errorMessage(error, fallback) {
  return error?.message || fallback;
}

function Notice({ error, children }) {
  return <p role={error ? "alert" : "status"} className={error ? styles.error : styles.success}>{children}</p>;
}

function Field({ label, children }) {
  return <label className={styles.field}><span>{label}</span>{children}</label>;
}

function CompetitionFields({ values, setValues, editing, disabled }) {
  const change = (name) => (event) => setValues(current => ({
    ...current, [name]: event.target.type === "checkbox" ? event.target.checked : event.target.value,
  }));
  return (
    <fieldset disabled={disabled} className={styles.fieldset}>
      <div className={styles.formGrid}>
        <Field label="Competition name"><input required value={values.name} onChange={change("name")} placeholder="Competition name" /></Field>
        <Field label="Sub-label (optional)"><input value={values.sub} onChange={change("sub")} placeholder="Season or edition" /></Field>
        <Field label="Country"><input value={values.country} onChange={change("country")} placeholder="Country" /></Field>
        <Field label="Competition logo URL"><input type="url" value={values.logoUrl} onChange={change("logoUrl")} placeholder="https://..." /></Field>
        <AdminColourPicker label="Header colour" value={values.themeColor} onChange={themeColor => setValues(current => ({ ...current, themeColor }))} />
        <Field label="Format">
          <select value={values.format} onChange={change("format")}>
            <option value="friendly">Friendly</option>
            <option value="league">League</option>
            <option value="tournament">Tournament</option>
          </select>
        </Field>
        <Field label="Match duration">
          <select value={values.duration} onChange={change("duration")}>
            {[...new Set([60, 70, 80, 90, Number(values.duration)])].sort((a,b) => a-b).map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}
          </select>
        </Field>
        {values.format === "tournament" && <>
          <Field label="Number of groups"><input type="number" required min="1" max="26" value={values.groupCount} onChange={change("groupCount")} /></Field>
          <Field label="Teams per group"><input type="number" required min="2" max="32" value={values.teamsPerGroup} onChange={change("teamsPerGroup")} /></Field>
        </>}
      </div>
      {editing && <label className={styles.check}>
        <input type="checkbox" checked={values.quickPlayers} onChange={change("quickPlayers")} />
        <span>Allow quick player registration for matches without published lineups</span>
      </label>}
    </fieldset>
  );
}

function settingsArgs(values) {
  const groups = values.format === "tournament" ? Number(values.groupCount) : 0;
  const perGroup = values.format === "tournament" ? Number(values.teamsPerGroup) : 0;
  if (!values.name.trim()) throw Error("Enter a competition name.");
  if (values.format === "tournament" && (!Number.isInteger(groups) || groups < 1 || groups > 26 || !Number.isInteger(perGroup) || perGroup < 2 || perGroup > 32)) {
    throw Error("Enter 1 to 26 groups and 2 to 32 teams per group.");
  }
  return [values.name.trim(), values.sub.trim() || null, Number(values.duration), values.format, groups, perGroup, {
    country: values.country, logoUrl: values.logoUrl, themeColor: values.themeColor, quickPlayers: values.quickPlayers,
  }];
}

// Key the workspace by organisation so no previous organisation's data remains
// on screen when the active organisation changes.
export function CompetitionDirectory() {
  const { role, activeOrganizationId } = useAuth();
  if (role !== "admin" || !activeOrganizationId) return null;
  return <Directory key={activeOrganizationId} organizationId={activeOrganizationId} />;
}

function Directory({ organizationId }) {
  const [competitions, setCompetitions] = useState(null);
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const [values, setValues] = useState(() => initialFields());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const load = useCallback(async () => {
    try { setCompetitions(await listCompetitions(organizationId)); }
    catch (e) { setError(errorMessage(e, "Could not load competitions.")); }
  }, [organizationId]);
  useEffect(() => { load(); }, [load]);

  async function create(event) {
    event.preventDefault();
    setBusy(true); setError(""); setMessage("");
    try {
      const { error: failure } = await addCompetition(organizationId, ...settingsArgs(values));
      if (failure) throw failure;
      setCreating(false); setValues(initialFields()); setSearch(""); setMessage("Competition created.");
      await load();
    } catch (e) { setError(errorMessage(e, "Could not create competition.")); }
    finally { setBusy(false); }
  }
  const filtered = (competitions || []).filter(competition =>
    [competitionName(competition), competition.name, competition.sub, formatName(competition.competition_type)]
      .filter(Boolean).join(" ").toLowerCase().includes(search.trim().toLowerCase()));

  return <div className={styles.workspace}>
    <div className={styles.pageHeader}>
      <div><h1>Competitions</h1><p className={styles.muted}>Manage competition settings, teams and qualification rules.</p></div>
      <button type="button" className={creating ? styles.secondary : styles.primary} onClick={() => setCreating(value => !value)} disabled={busy} aria-expanded={creating}>
        {creating ? "Cancel" : <><Plus size={18} aria-hidden="true" /> New competition</>}
      </button>
    </div>
    {creating && <form className={styles.panel} onSubmit={create}>
      <h2>New competition</h2>
      <CompetitionFields values={values} setValues={setValues} disabled={busy} />
      <button type="submit" className={styles.primary} disabled={busy}>{busy ? "Creating..." : "Create competition"}</button>
    </form>}
    {error && <Notice error>{error}</Notice>}
    {message && <Notice>{message}</Notice>}
    <div className={styles.directoryTools}>
      <label className={styles.search}><Search size={18} aria-hidden="true" /><input type="search" aria-label="Search competitions" placeholder="Search competitions" value={search} onChange={event => setSearch(event.target.value)} /></label>
      {competitions && <span className={styles.muted}>{filtered.length} {filtered.length === 1 ? "competition" : "competitions"}</span>}
    </div>
    {competitions === null ? (error ? <p role="alert" className={styles.muted}>Could not load competitions.</p> : <div className="tl-admin-skeleton" role="status" aria-label="Loading competitions"><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /></div>) :
      filtered.length === 0 ? <p className={styles.panel}>{search ? "No matching competitions." : "No competitions yet."}</p> :
      <div className={styles.directoryGrid}>
        {filtered.map(competition => <Link href={`/admin/competitions/${competition.id}`} className={styles.competitionCard} key={competition.id}>
          <Crest logo={competition.logo_url} label={competitionName(competition)} size={46} />
          <div className={styles.cardBody}>
            <strong>{competitionName(competition)}</strong>
            <span className={styles.muted}>{[formatName(competition.competition_type), competition.sub, competition.country].filter(Boolean).join(" · ")}</span>
            {competition.competition_type === "tournament" && <span className={styles.muted}>{Number(competition.group_count) || 0} groups · {Number(competition.teams_per_group) || 0} teams per group</span>}
          </div>
          <ChevronRight size={21} aria-hidden="true" className={styles.chevron} />
        </Link>)}
      </div>}
  </div>;
}

export function CompetitionDetail({ id }) {
  const { role, activeOrganizationId } = useAuth();
  if (role !== "admin" || !activeOrganizationId) return null;
  return <Detail key={`${activeOrganizationId}:${id}`} id={id} organizationId={activeOrganizationId} />;
}

function BackLink() {
  return <Link href="/admin/competitions" className={styles.back}><ArrowLeft size={17} aria-hidden="true" /> All competitions</Link>;
}

function Detail({ id, organizationId }) {
  const [snapshot, setSnapshot] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let current = true;
    setError("");
    async function load() {
      try {
        const [competitions, teams] = await Promise.all([listCompetitions(organizationId), listTeams(organizationId)]);
        const competition = competitions.find(item => item.id === id);
        if (!current) return;
        if (!competition) { setSnapshot({ competition: null }); return; }
        const entries = await listCompetitionTeams(competition.id);
        if (current) setSnapshot({ competition, teams, entries });
      } catch (e) { if (current) setError(errorMessage(e, "Could not load this competition.")); }
    }
    load();
    return () => { current = false; };
  }, [id, organizationId]);
  return <div className={styles.workspace}>
    <BackLink />
    {error ? <Notice error>{error}</Notice> : !snapshot ? <div className="tl-admin-skeleton" role="status" aria-label="Loading competition"><span aria-hidden="true" /><span aria-hidden="true" /><span aria-hidden="true" /></div>
      : !snapshot.competition ? <p className={styles.panel}>This competition is not available in your current organisation.</p>
      : <DetailEditor initial={snapshot} organizationId={organizationId} />}
  </div>;
}

function DetailEditor({ initial, organizationId }) {
  const router = useRouter();
  const [competition, setCompetition] = useState(initial.competition);
  const [entries, setEntries] = useState(initial.entries);
  const teams = initial.teams;
  const [values, setValues] = useState(() => initialFields(initial.competition));
  const [tab, setTab] = useState("settings");
  const [visitedKnockout, setVisitedKnockout] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [teamSearch, setTeamSearch] = useState("");
  const [registeredOnly, setRegisteredOnly] = useState(false);
  const isTournament = competition.competition_type === "tournament";
  const tabs = [{ id: "settings", label: "Settings" }, { id: "teams", label: isTournament ? "Teams & groups" : "Teams" },
    ...(isTournament ? [{ id: "knockout", label: "Knockout progression" }] : [])];
  const clearNotice = () => { setError(""); setMessage(""); };
  const entryByTeam = Object.fromEntries(entries.map(entry => [entry.team_id, entry]));
  const filteredTeams = teams.filter(team => (!registeredOnly || entryByTeam[team.id]) &&
    [team.name, team.display_name].filter(Boolean).join(" ").toLowerCase().includes(teamSearch.trim().toLowerCase()))
    .sort((a,b) => Number(Boolean(entryByTeam[b.id])) - Number(Boolean(entryByTeam[a.id])) ||
      Number(entryByTeam[a.id]?.group_number || 0) - Number(entryByTeam[b.id]?.group_number || 0) ||
      (a.display_name || a.name).localeCompare(b.display_name || b.name));
  const reloadEntries = async () => { setEntries(await listCompetitionTeams(competition.id)); };

  function selectTab(next) {
    setTab(next); clearNotice();
    if (next === "knockout") setVisitedKnockout(true);
  }

  async function saveSettings(event) {
    event.preventDefault(); clearNotice();
    setBusy(true);
    try {
      const args = settingsArgs(values);
      const [, , , format, groups, perGroup] = args;
      if (format === "tournament") {
        if (entries.some(entry => Number(entry.group_number) > groups)) throw Error("Move teams out of groups above the new group limit first.");
        if (groupNumbers(groups).some(group => entries.filter(entry => Number(entry.group_number) === group).length > perGroup)) {
          throw Error("Move teams out of groups that exceed the new group size first.");
        }
      }
      if (isTournament && format !== "tournament" && !window.confirm("Change this tournament's format and clear its current group assignments?")) return;
      const { error: failure } = await updateCompetition(competition.id, ...args);
      if (failure) throw failure;
      // Keep the saved format in sync even if a subsequent refresh fails.
      setCompetition(current => ({ ...current, name: args[0], sub: args[1], match_duration_minutes: args[2],
        competition_type: format, group_count: groups, teams_per_group: perGroup,
        country: values.country, logo_url: values.logoUrl || null, theme_color: values.themeColor,
        allow_event_players: values.quickPlayers }));
      if (format !== "tournament") {
        setVisitedKnockout(false);
        const results = await Promise.all(entries.filter(entry => entry.group_number).map(entry => setCompetitionTeam(competition.id, entry.team_id, null)));
        const failed = results.find(result => result.error);
        if (failed) { await reloadEntries(); throw Error("Settings saved, but some group assignments could not be cleared. " + failed.error.message); }
      }
      await reloadEntries();
      const competitions = await listCompetitions(organizationId);
      const saved = competitions.find(item => item.id === competition.id);
      if (saved) { setCompetition(saved); setValues(initialFields(saved)); }
      setMessage("Competition settings saved.");
    } catch (e) { setError(errorMessage(e, "Could not save competition settings.")); }
    finally { setBusy(false); }
  }

  async function changeRegistration(teamId, value) {
    clearNotice(); setBusy(true);
    try {
      if (!value) {
        const { error: failure } = await removeCompetitionTeam(competition.id, teamId);
        if (failure) throw failure;
      } else {
        const group = isTournament ? Number(value) : null;
        if (isTournament) {
          const count = entries.filter(entry => Number(entry.group_number) === group && entry.team_id !== teamId).length;
          if (!groupNumbers(competition.group_count).includes(group)) throw Error("Choose a valid group.");
          if (count >= Number(competition.teams_per_group)) throw Error(`${groupName(group)} already has ${competition.teams_per_group} teams.`);
        }
        const { error: failure } = await setCompetitionTeam(competition.id, teamId, group);
        if (failure) throw failure;
      }
      await reloadEntries(); setMessage(value ? "Team registration saved." : "Team removed from this competition.");
    } catch (e) { setError(errorMessage(e, "Could not update team registration.")); }
    finally { setBusy(false); }
  }

  async function removeCompetition() {
    if (!window.confirm(`Delete ${competitionName(competition)}? This permanently removes the competition and may affect linked registrations, editions and fixtures. Continue?`)) return;
    clearNotice(); setBusy(true);
    try {
      const { error: failure } = await deleteCompetition(competition.id);
      if (failure) throw failure;
      router.push("/admin/competitions");
    } catch (e) { setError(errorMessage(e, "Could not delete competition.")); setBusy(false); }
  }

  return <>
    <div className={styles.detailHeader}>
      <Crest logo={competition.logo_url} label={competitionName(competition)} size={56} />
      <div className={styles.cardBody}>
        <h1>{competitionName(competition)}</h1>
        <p className={styles.muted}>{[formatName(competition.competition_type), competition.sub, competition.country].filter(Boolean).join(" · ")}</p>
      </div>
      <Link href={`/admin/matches/competition/${competition.id}`} className={styles.secondary}>View matches <ChevronRight size={16} aria-hidden="true" /></Link>
    </div>
    <nav aria-label="Competition sections" className={styles.tabs}>
      {tabs.map(item => <button key={item.id} type="button" aria-pressed={tab === item.id} onClick={() => selectTab(item.id)} disabled={busy}>{item.label}</button>)}
    </nav>

    {error && <Notice error>{error}</Notice>}
    {message && <Notice>{message}</Notice>}

    <section className={styles.panel} hidden={tab !== "settings"}>
      <h2>Competition settings</h2>
      <form onSubmit={saveSettings}>
        <CompetitionFields values={values} setValues={setValues} editing disabled={busy} />
        <div className={styles.actions}>
          <button type="submit" className={styles.primary} disabled={busy}>{busy ? "Saving..." : "Save settings"}</button>
          <button type="button" className={styles.danger} onClick={removeCompetition} disabled={busy}>Delete competition</button>
        </div>
      </form>
    </section>

    <section className={styles.panel} hidden={tab !== "teams"}>
      <div className={styles.sectionHeading}>
        <div><h2>{isTournament ? "Teams & groups" : "Registered teams"}</h2>
          <p className={styles.muted}>{entries.length} registered {entries.length === 1 ? "team" : "teams"}{isTournament ? ` · ${competition.group_count} groups · Up to ${competition.teams_per_group} teams per group` : ""}</p></div>
      </div>
      {isTournament && <div className={styles.groupSummary}>
        {groupNumbers(competition.group_count).map(group => <span key={group}>{groupName(group)} <strong>{entries.filter(entry => Number(entry.group_number) === group).length}/{competition.teams_per_group}</strong></span>)}
      </div>}
      <div className={styles.directoryTools}>
        <label className={styles.search}><Search size={18} aria-hidden="true" /><input type="search" aria-label="Search teams" placeholder="Search teams" value={teamSearch} onChange={event => setTeamSearch(event.target.value)} /></label>
        <label className={styles.check}><input type="checkbox" checked={registeredOnly} onChange={event => setRegisteredOnly(event.target.checked)} /> Registered only</label>
      </div>
      {competition.competition_type === "friendly" && <p className={styles.muted}>Registration is optional for friendly competitions.</p>}
      {competition.competition_type === "league" && <p className={styles.muted}>Registered teams are included in the league table, even before their first match.</p>}
      <div className={styles.teamList}>
        {filteredTeams.length === 0 && <p className={styles.muted}>No matching teams.</p>}
        {filteredTeams.map(team => {
          const entry = entryByTeam[team.id];
          const name = team.display_name || team.name;
          return <div key={team.id} className={styles.teamRow}>
            <Crest logo={team.logo_url} label={name} size={32} />
            <span className={styles.teamName}>{name}</span>
            {isTournament ? <select aria-label={`Group for ${name}`} value={entry?.group_number || ""} disabled={busy} onChange={event => changeRegistration(team.id, event.target.value)}>
              <option value="">Not registered</option>
              {groupNumbers(competition.group_count).map(group => <option key={group} value={group}>{groupName(group)}</option>)}
            </select> : <input type="checkbox" aria-label={`Register ${name}`} checked={Boolean(entry)} disabled={busy} onChange={event => changeRegistration(team.id, event.target.checked ? "registered" : "")} />}
          </div>;
        })}
      </div>
    </section>

    {isTournament && visitedKnockout && <div hidden={tab !== "knockout"}>
      <KnockoutProgressionEditor competition={competition} teams={teams} standalone />
    </div>}
  </>;
}
