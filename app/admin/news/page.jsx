"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";
import { safeCoverUrl } from "@/lib/discovery.mjs";
import { competitionLabel } from "@/lib/competition-name.mjs";

export default function Page() {
  const { activeOrganizationId, role } = useAuth();
  if (role !== "admin") return <p>Only organisation administrators can publish news.</p>;
  return <NewsEditor key={activeOrganizationId} organizationId={activeOrganizationId} />;
}

function NewsEditor({ organizationId }) {
  const [posts, setPosts] = useState([]);
  const [version, setVersion] = useState(0);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [cover, setCover] = useState("");
  const [competition, setCompetition] = useState("");
  const [team, setTeam] = useState("");
  const [competitions, setCompetitions] = useState([]);
  const [teams, setTeams] = useState([]);
  const [editing, setEditing] = useState(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    Promise.all([
      supabase.from("competitions").select("id,name").eq("organization_id", organizationId).order("name"),
      supabase.from("teams").select("id,name").eq("organization_id", organizationId).order("name"),
    ]).then(([c, t]) => { if (active) { if (!c.error) setCompetitions(c.data || []); if (!t.error) setTeams(t.data || []); } });
    return () => { active = false; };
  }, [organizationId]);
  useEffect(() => {
    let active = true;
    supabase.from("news_posts").select("*").eq("organization_id", organizationId)
      .order("published_at", { ascending: false, nullsFirst: false }).limit(100).then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage(error.message);
        else setPosts(data);
      });
    return () => { active = false; };
  }, [organizationId, version]);

  function reset() { setEditing(null); setTitle(""); setBody(""); setCover(""); setTeam(""); setCompetition(""); }
  function edit(post) { setEditing(post); setTitle(post.title); setBody(post.body); setCover(post.cover_image_url || ""); setTeam(post.team_id || ""); setCompetition(post.competition_id || ""); }
  async function save(post) {
    setBusy(true);
    setMessage("");
    try {
      const timestamp = new Date().toISOString();
      if (!post && cover.trim() && !safeCoverUrl(cover.trim())) throw new Error("Use a valid HTTPS image URL.");
      const values = { title: title.trim(), body: body.trim(), cover_image_url: safeCoverUrl(cover.trim()), competition_id: competition || null, team_id: team || null };
      const query = post
        ? supabase.from("news_posts").update({ published_at: post.published_at ? null : timestamp }).eq("organization_id", organizationId).eq("id", post.id)
        : editing
          ? supabase.from("news_posts").update(values).eq("organization_id", organizationId).eq("id", editing.id)
          : supabase.from("news_posts").insert({ organization_id: organizationId, ...values, published_at: timestamp });
      const { error } = await query.select("id").single();
      if (error) throw error;
      if (!post) reset();
      setMessage(post ? (post.published_at ? "News unpublished." : "News published.") : editing ? "Article updated." : "News published.");
      setVersion((value) => value + 1);
    } catch (error) {
      setMessage(error.message || "News could not be saved.");
    } finally {
      setBusy(false);
    }
  }

  const field = "w-full rounded-lg border bg-transparent p-3";
  return <div className="mx-auto max-w-3xl space-y-4">
    <h1 className="text-xl font-bold">News</h1>
    <form className="space-y-3" onSubmit={(event) => { event.preventDefault(); if (!busy && title.trim() && body.trim()) save(); }}>
      <label className="block">Headline<input required maxLength={140} className={field} value={title} onChange={(event) => setTitle(event.target.value)} /></label>
      <label className="block">Article<textarea required maxLength={10000} rows={7} className={field} value={body} onChange={(event) => setBody(event.target.value)} /></label>
      <label className="block">Cover image URL (optional)<input type="url" className={field} value={cover} onChange={(event) => setCover(event.target.value)} placeholder="https://…" /></label>
      <label className="block">Related competition (optional)<select className={field} value={competition} onChange={(event) => setCompetition(event.target.value)}><option value="">None</option>{competitions.map((item) => <option key={item.id} value={item.id}>{competitionLabel(item.name, item.id)}</option>)}</select></label>
      <label className="block">Related team (optional)<select className={field} value={team} onChange={(event) => setTeam(event.target.value)}><option value="">None</option>{teams.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
      <button type="submit" disabled={busy || !title.trim() || !body.trim()} className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50">{editing ? "Save changes" : "Publish news"}</button>
      {editing && <button type="button" disabled={busy} className="ml-3 underline" onClick={reset}>Cancel edit</button>}
    </form>
    <p role="status">{message}</p>
    {posts.length > 0 && <section className="space-y-2">
      <h2 className="font-bold">Articles</h2>
      {posts.map((post) => <div key={post.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <span>{post.title}</span>
        <div className="flex shrink-0 gap-3"><button type="button" disabled={busy} onClick={() => edit(post)} className="font-bold underline">Edit</button><button type="button" disabled={busy} onClick={() => save(post)} className="font-bold underline">{post.published_at ? "Unpublish" : "Republish"}</button></div>
      </div>)}
    </section>}
  </div>;
}
