"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { getMatchLineups, listPlayers, saveMatchLineup } from "@/lib/db";
import { DEFAULT_FORMATION, FORMATION_OPTIONS, getFormationSlots } from "@/lib/formations";
import { supabase } from "@/lib/supabase";
import LineupShirtNumbers from "@/components/admin/LineupShirtNumbers";
import { lineupNumberError, eligibleCaptainId, replaceDraftStarter } from "@/lib/match-lineup-management.mjs";
import LineupPlayerActions from "@/components/admin/LineupPlayerActions";
import CaptainBadge from "@/components/CaptainBadge";

const positions = ["Goalkeeper", "Defender", "Midfielder", "Forward"];
const input = "w-full rounded-lg border border-slate-600 bg-slate-900 px-3 py-2 text-white";
const button = "rounded-lg bg-emerald-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-50";
const panel = "space-y-4 rounded-xl bg-slate-800 p-4";

export default function TeamPortal() {
  const { user, profile, loading, accessError, retryAccess, signIn, signOut } = useAuth();
  const [assignment, setAssignment] = useState(null);
  const [message, setMessage] = useState("");
  const [signingIn, setSigningIn] = useState(false);
  const eligible = !loading && !accessError && profile?.role === "team_rep" && profile.status === "active";

  useEffect(() => {
    let current = true;
    if (eligible && user) {
      supabase.from("team_representatives").select("team:teams(id,name,display_name)")
        .eq("user_id", user.id).maybeSingle().then(({ data, error }) => {
          if (!current) return;
          setAssignment({ user: user.id, team: data?.team, error: error?.message });
        });
    }
    return () => { current = false; };
  }, [eligible, user]);

  async function submitLogin(event) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    setSigningIn(true);
    setMessage("");
    try {
      const { error } = await signIn(fields.get("email").trim(), fields.get("password"));
      if (error) setMessage(error.message);
    } catch {
      setMessage("Sign-in failed. Please try again.");
    } finally {
      setSigningIn(false);
    }
  }

  const verified = eligible && assignment?.user === user?.id ? assignment : null;
  return <main className="min-h-screen bg-slate-950 px-4 py-6 text-white">
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">Touchline Team Portal</h1>
        {user ? <button onClick={signOut}>Sign out</button> : <Link href="/">Public matches</Link>}
      </header>
      {!user && !loading && !accessError && <form className={panel} onSubmit={submitLogin}>
        <label className="block">Email <input required name="email" type="email" autoComplete="username" className={input} /></label>
        <label className="block">Password <input required name="password" type="password" autoComplete="current-password" className={input} /></label>
        <button className={button} disabled={signingIn}>Sign in as team representative</button>
        {message && <p role="alert">{message}</p>}
      </form>}
      {(loading || (eligible && !verified)) && <p role="status">Checking team access…</p>}
      {accessError && <div role="alert"><p>Could not check team access. Check your connection.</p><button className={button} onClick={retryAccess}>Try again</button></div>}
      {user && !loading && !accessError && !eligible && <p>This account has no team portal access. Use the login assigned by your organiser.</p>}
      {verified && !verified.team && <p>{verified.error || "No team is assigned to this account. Contact the organiser."}</p>}
      {verified?.team && <TeamWorkspace key={verified.team.id} team={verified.team} />}
    </div>
  </main>;
}

function TeamWorkspace({ team }) {
  const [players, setPlayers] = useState([]);
  const [matches, setMatches] = useState([]);
  const [matchId, setMatchId] = useState("");
  const [error, setError] = useState("");
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState("");

  useEffect(() => {
    let current = true;
    Promise.all([
      listPlayers(team.id),
      supabase.from("matches").select("id,match_date,kickoff,home:home_id(name),away:away_id(name)")
        .or(`home_id.eq.${team.id},away_id.eq.${team.id}`).eq("status", "scheduled")
        .is("locked_at", null).eq("operation_mode", "live").order("match_date").order("kickoff"),
    ]).then(([squad, fixtures]) => {
      if (!current) return;
      if (fixtures.error) throw fixtures.error;
      setPlayers(squad);
      setMatches(fixtures.data || []);
    }).catch((failure) => { if (current) setError(failure.message); });
    return () => { current = false; };
  }, [team.id]);

  async function savePlayer(event) {
    event.preventDefault();
    setSaving(true);
    setError("");
    setSaved("");
    const form = event.currentTarget;
    const values = new FormData(form);
    try {
      const { error: failure } = await supabase.rpc("save_team_rep_player", {
        p_team_id: team.id, p_player_id: editing?.id || null, p_name: values.get("name"),
        p_number: null,
        p_position: values.get("position"),
      });
      if (failure) throw failure;
      setPlayers(await listPlayers(team.id));
      form.reset();
      setEditing(null);
      setSaved("Squad updated.");
    } catch (failure) {
      setError(failure.message);
    } finally {
      setSaving(false);
    }
  }

  return <>
    <h2 className="text-xl font-bold">{team.display_name || team.name}</h2>
    {error && <p role="alert">{error}</p>}
    <section className={panel}>
      <h3 className="text-lg font-bold">Squad</h3>
      <ul className="space-y-2">{players.map((player) => (
        <li key={player.id} className="flex items-center justify-between gap-3">
          <span>{[player.name, player.position].filter((value) => value != null && value !== "").join(" · ")}</span>
          <button type="button" disabled={saving} onClick={() => setEditing(player)} aria-label={`Edit ${player.name}`}>Edit</button>
        </li>
      ))}</ul>
      <form key={editing?.id || "new"} onSubmit={savePlayer} className="grid gap-3 sm:grid-cols-3">
        <label>Player name <input name="name" required maxLength={120} defaultValue={editing?.name} className={input} /></label>
        <label>Position <select name="position" required defaultValue={positions.includes(editing?.position) ? editing.position : ""} className={input}>
          <option value="">Select position</option>
          {positions.map((position) => <option key={position}>{position}</option>)}
        </select></label>
        <button className={button} disabled={saving}>{editing ? "Save player" : "Add to squad"}</button>
        {editing && <button type="button" disabled={saving} onClick={() => setEditing(null)}>Cancel edit</button>}
      </form>
      {saved && <p role="status">{saved}</p>}
    </section>
    <section className={panel}>
      <h3 className="text-lg font-bold">Match line-up</h3>
      <label className="block">Scheduled match
        <select className={input} value={matchId} onChange={(event) => setMatchId(event.target.value)}>
          <option value="">{matches.length ? "Choose a match" : "No matches open for submission"}</option>
          {matches.map((match) => <option key={match.id} value={match.id}>
            {[match.match_date, match.kickoff, `${match.home?.name || "TBD"} vs ${match.away?.name || "TBD"}`].filter(Boolean).join(" · ")}
          </option>)}
        </select>
      </label>
      {matchId && <LineupForm key={matchId} matchId={matchId} teamId={team.id} players={players} />}
    </section>
  </>;
}

function LineupForm({ matchId, teamId, players }) {
  const [lineup, setLineup] = useState(null);
  const [selectedPlayerId, setSelectedPlayerId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let current = true;
    getMatchLineups(matchId).then((lineups) => {
      if (!current) return;
      const existing = lineups[teamId];
      setLineup({
        formation: existing?.formation || DEFAULT_FORMATION,
        starters: Array.from({ length: 11 }, (_, i) => existing?.starters.find((player) => player.slotIndex === i)?.id || ""),
        substitutes: existing?.substitutes.map((player) => player.id) || [],
        captainId: existing?.captainId || null,
        numbers: Object.fromEntries([...(existing?.starters || []), ...(existing?.substitutes || [])].map((player) => [player.id, String(player.number ?? "")])),
      });
    }).catch((error) => { if (current) { setFailed(true); setMessage(error.message); } });
    return () => { current = false; };
  }, [matchId, teamId]);

  async function submit(event) {
    event.preventDefault();
    const validation = lineupNumberError(lineup);
    if (validation) { setFailed(true); setMessage(validation); return; }
    setBusy(true);
    setMessage("");
    setFailed(false);
    try {
      const { error } = await saveMatchLineup(matchId, teamId, lineup);
      if (error) throw error;
      setMessage("Starting line-up and bench submitted.");
    } catch (error) {
      setFailed(true);
      setMessage(error.message);
    } finally {
      setBusy(false);
    }
  }

  if (!lineup) return <p role={failed ? "alert" : "status"}>{message || "Loading line-up…"}</p>;
  const captainId = eligibleCaptainId(lineup.starters, lineup.captainId);
  const selectedPlayer = lineup.starters.includes(selectedPlayerId) ? players.find((player) => player.id === selectedPlayerId) : null;
  return <form onSubmit={submit} className="space-y-3">
    <fieldset disabled={busy} className="space-y-3">
      <label className="block">Formation
        <select className={input} value={lineup.formation} onChange={(event) => setLineup({ ...lineup, formation: event.target.value })}>
          {[...new Set([lineup.formation, ...FORMATION_OPTIONS])].map((formation) => <option key={formation}>{formation}</option>)}
        </select>
      </label>
      <div className="grid gap-2 sm:grid-cols-2">
        {getFormationSlots(lineup.formation).map(({ label, index }) => <div key={index}><label className="block">{label}
          <select required className={input} value={lineup.starters[index]} onChange={(event) => {
            const playerId = event.target.value;
            setSelectedPlayerId(null);
            setLineup((value) => {
              const starters = value.starters.map((id, slot) => slot === index ? playerId : id);
              return { ...value, starters, substitutes: value.substitutes.filter((id) => id !== playerId), captainId: eligibleCaptainId(starters, value.captainId) };
            });
          }}>
            <option value="">Choose player</option>
            {players.filter((player) => player.id === lineup.starters[index] || !lineup.starters.includes(player.id))
              .map((player) => <option key={player.id} value={player.id}>{player.name}</option>)}
          </select>
        </label>
        {lineup.starters[index] && <button type="button" onClick={() => setSelectedPlayerId(lineup.starters[index])} className="mt-1 flex min-h-10 w-full items-center gap-2 rounded-lg border border-slate-600 px-3 py-2 text-sm text-white">{captainId === lineup.starters[index] && <CaptainBadge />} Player actions</button>}
        </div>)}
      </div>
      <p className="text-sm text-slate-200">{captainId ? `Captain: ${players.find((p) => p.id === captainId)?.name || "Selected"}` : "Captain not selected"}</p>
      {selectedPlayer && <LineupPlayerActions key={selectedPlayer.id} player={selectedPlayer} isCaptain={captainId === selectedPlayer.id} canCaptain disabled={busy}
        substitutes={players.filter((p) => lineup.substitutes.includes(p.id))}
        swaps={players.filter((p) => lineup.starters.includes(p.id) && p.id !== selectedPlayer.id)}
        onCaptain={() => { setLineup((value) => ({ ...value, captainId: eligibleCaptainId(value.starters, selectedPlayer.id) })); setSelectedPlayerId(null); }}
        onSubstitute={(incomingId) => { setLineup((value) => replaceDraftStarter(value, selectedPlayer.id, incomingId)); setSelectedPlayerId(null); }}
        onSwap={(targetId) => {
          setLineup((value) => ({ ...value, starters: value.starters.map((id) => id === selectedPlayer.id ? targetId : id === targetId ? selectedPlayer.id : id) }));
          setSelectedPlayerId(null);
        }}
        onCancel={() => setSelectedPlayerId(null)} />}
      <fieldset className="space-y-2">
        <legend className="font-bold">Bench</legend>
        {players.filter((player) => !lineup.starters.includes(player.id)).map((player) => <label key={player.id} className="flex gap-2">
          <input type="checkbox" checked={lineup.substitutes.includes(player.id)} onChange={(event) => {
            const checked = event.target.checked;
            setLineup((value) => ({ ...value, substitutes: checked ? [...value.substitutes, player.id] : value.substitutes.filter((id) => id !== player.id) }));
          }} /> {player.name}
        </label>)}
      </fieldset>
      <LineupShirtNumbers lineup={lineup} squad={players} disabled={busy} onChange={(playerId, number) => setLineup((value) => ({ ...value, numbers: { ...value.numbers, [playerId]: number } }))} />
      <button className={button}>Submit starting line-up and bench</button>
    </fieldset>
    {message && <p role={failed ? "alert" : "status"}>{message}</p>}
  </form>;
}
