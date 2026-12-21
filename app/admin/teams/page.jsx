"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ChevronRight } from "lucide-react";
import { addTeam, listTeams, updateTeamProfile, uploadTeamMedia } from "@/lib/db";
import { useAuth } from "@/components/AuthProvider";
import { Crest } from "@/components/ui";
import AdminColourPicker from "@/components/admin/AdminColourPicker";
import { TEAM_COLOURS } from "@/lib/teamColors";

function internalTeamCode(name) {
  const words = String(name || "").match(/[A-Za-z0-9]+/g) || [];
  return words.map((word) => word[0]).join("").slice(0, 4).toUpperCase() || "TEAM";
}

export default function Teams() {
  const { activeOrganizationId } = useAuth();
  const [teams, setTeams] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [query, setQuery] = useState("");
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [color, setColor] = useState(TEAM_COLOURS[0].value);
  const [logoFile, setLogoFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const load = useCallback(() => listTeams(activeOrganizationId).then(setTeams).catch(() => {}), [activeOrganizationId]);
  useEffect(() => { if (activeOrganizationId) load(); }, [activeOrganizationId, load]);

  async function submit(event) {
    event.preventDefault();
    const form = event.currentTarget;
    if (!name.trim()) return;
    if (!logoFile) {
      setErr("Select the team logo before adding the team.");
      return;
    }
    if (logoFile && !logoFile.type?.match(/^image\/(jpeg|png|webp)$/)) {
      setErr("Use a JPG, PNG or WebP team logo.");
      return;
    }
    if (logoFile && logoFile.size > 5 * 1024 * 1024) {
      setErr("The team logo must be 5 MB or smaller.");
      return;
    }
    setBusy(true);
    setErr("");
    const officialName = name.trim();
    const publicName = displayName.trim() || null;
    const badgeCode = internalTeamCode(officialName);
    const { data: createdTeam, error } = await addTeam(activeOrganizationId, officialName, publicName, badgeCode, color);
    if (error) {
      setBusy(false);
      setErr(error.message);
      return;
    }

    if (logoFile && createdTeam) {
      try {
        const logoUrl = await uploadTeamMedia(logoFile, createdTeam.id, "crests");
        const saved = await updateTeamProfile(createdTeam.id, {
          name: officialName,
          display_name: publicName,
          short: badgeCode,
          color,
          country: "Ghana",
          logo_url: logoUrl,
        });
        if (saved.error) throw saved.error;
      } catch (uploadError) {
        setErr(`Team added, but the logo was not saved. ${uploadError.message || "Open the team and try again."}`);
      }
    }

    setName("");
    setDisplayName("");
    setLogoFile(null);
    form.reset();
    await load();
    setBusy(false);
  }

  const visibleTeams = teams.filter((team) => `${team.name || ""} ${team.display_name || ""}`.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <div>
      <h1 style={{ fontSize: 20, marginBottom: 6 }}>Teams</h1>
      <div className="admin-team-toolbar">
        <input aria-label="Search teams" type="search" placeholder="Search teams" value={query} onChange={(event) => setQuery(event.target.value)} style={inp} />
        <button type="button" aria-expanded={showAdd} aria-controls="admin-add-team" onClick={() => setShowAdd((open) => !open)} className="admin-primary-button">{showAdd ? "Close form" : "Add team"}</button>
      </div>

      <form id="admin-add-team" hidden={!showAdd} onSubmit={submit} style={{ ...card, marginBottom: 20 }}>
        <div style={formRow}>
          <Field label="Official team name"><input value={name} onChange={(event) => setName(event.target.value)} placeholder="Official team name" style={inp} /></Field>
          <Field label="Display name (optional)"><input value={displayName} onChange={(event) => setDisplayName(event.target.value)} placeholder="Short team name" maxLength={40} style={inp} /></Field>
          <AdminColourPicker label="Fallback badge colour" value={color} onChange={setColor} />
          <NewTeamLogoPicker file={logoFile} onChange={setLogoFile} color={color} name={displayName || name} />
          <button type="submit" disabled={busy} style={btn}>{busy ? "Adding..." : "Add team"}</button>
        </div>
        {err && <div style={{ color: "var(--tl-color-red)", fontSize: 12, marginTop: 10 }}>{err}</div>}
      </form>

      <div style={{ ...card, padding: 0, overflow: "hidden" }}>
        {teams.length === 0 && <div style={{ color: "var(--admin-dim)", padding: 20, fontSize: 14 }}>No teams registered.</div>}
        {teams.length > 0 && visibleTeams.length === 0 && <div style={{ padding: 20 }}>No matching teams.</div>}
        {visibleTeams.map((team, index) => (
          <Link key={team.id} href={`/admin/teams/${team.id}`} className="flex items-center" style={{ gap: 12, minHeight: 66, padding: "11px 16px", borderTop: index ? "1px solid var(--admin-divider)" : "none", color: "var(--admin-text)" }}>
            <Crest logo={team.logo_url} color={team.color} label={team.display_name || team.name} size={38} ring="#32363C" />
            <span style={{ flex: 1, minWidth: 0 }}>
              <span className="block truncate" style={{ fontSize: 14 }}>{team.name}</span>
              <span className="block truncate" style={{ color: "var(--admin-dim)", fontSize: 12, marginTop: 3 }}>{team.display_name || team.country || "Team profile"}</span>
            </span>
            <span className="inline-flex items-center gap-1" style={{ color: "var(--admin-dim)", fontSize: 12 }}>Manage <ChevronRight size={17} /></span>
          </Link>
        ))}
      </div>
    </div>
  );
}

function NewTeamLogoPicker({ file, onChange, color, name }) {
  const [preview, setPreview] = useState("");
  useEffect(() => {
    if (!file) { setPreview(""); return undefined; }
    const objectUrl = URL.createObjectURL(file);
    setPreview(objectUrl);
    return () => URL.revokeObjectURL(objectUrl);
  }, [file]);
  return <Field label="Team crest (required)"><div style={{ display: "flex", alignItems: "center", gap: 8 }}><Crest logo={preview} color={color} label={name || "Team"} size={38} ring="#32363C" /><input required type="file" accept="image/jpeg,image/png,image/webp" onChange={(event) => onChange(event.target.files?.[0] || null)} style={{ color: "var(--admin-dim)", fontSize: 11, maxWidth: 180 }} /></div></Field>;
}

function Field({ label, children }) { return <label style={{ display: "flex", flexDirection: "column", gap: 6, minWidth: 0 }}><span style={{ color: "var(--admin-dim)", fontSize: 12 }}>{label}</span>{children}</label>; }

const card = { background: "var(--admin-card)", border: "1px solid var(--admin-divider)", borderRadius: "var(--tl-radius-card)", padding: 16 };
const formRow = { display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))", gap: 12, alignItems: "end" };
const inp = { width: "100%", minWidth: 0, boxSizing: "border-box", padding: 10, borderRadius: "var(--tl-radius-control)", border: "1px solid var(--admin-divider)", background: "var(--admin-inset)", color: "var(--admin-text)", fontSize: 14, outline: "none", colorScheme: "dark" };
const btn = { padding: "10px 16px", borderRadius: "var(--tl-radius-control)", border: "none", background: "var(--admin-primary-bg)", color: "var(--admin-primary-fg)", cursor: "pointer" };
