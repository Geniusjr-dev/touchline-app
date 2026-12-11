"use client";

import { useEffect, useState } from "react";
import { useAuth } from "@/components/AuthProvider";
import { supabase } from "@/lib/supabase";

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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;
    supabase.from("news_posts").select("id,title,published_at").eq("organization_id", organizationId)
      .order("published_at", { ascending: false, nullsFirst: false }).limit(100).then(({ data, error }) => {
        if (!active) return;
        if (error) setMessage(error.message);
        else setPosts(data);
      });
    return () => { active = false; };
  }, [organizationId, version]);

  async function save(post) {
    setBusy(true);
    setMessage("");
    try {
      const timestamp = new Date().toISOString();
      const query = post
        ? supabase.from("news_posts").update({ published_at: post.published_at ? null : timestamp }).eq("organization_id", organizationId).eq("id", post.id)
        : supabase.from("news_posts").insert({ organization_id: organizationId, title: title.trim(), body: body.trim(), published_at: timestamp });
      const { error } = await query.select("id").single();
      if (error) throw error;
      if (!post) { setTitle(""); setBody(""); }
      setMessage(post?.published_at ? "News unpublished." : "News published.");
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
      <button type="submit" disabled={busy || !title.trim() || !body.trim()} className="rounded-lg bg-emerald-700 px-4 py-2 font-bold text-white disabled:opacity-50">Publish news</button>
    </form>
    <p role="status">{message}</p>
    {posts.length > 0 && <section className="space-y-2">
      <h2 className="font-bold">Articles</h2>
      {posts.map((post) => <div key={post.id} className="flex items-center justify-between gap-3 rounded-lg border p-3">
        <span>{post.title}</span>
        <button type="button" disabled={busy} onClick={() => save(post)} className="shrink-0 font-bold underline">{post.published_at ? "Unpublish" : "Republish"}</button>
      </div>)}
    </section>}
  </div>;
}
