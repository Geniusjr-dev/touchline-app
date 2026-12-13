"use client";

import { useEffect, useState } from "react";
import { BottomNav } from "@/components/ui";
import { supabase } from "@/lib/supabase";
import { useTheme } from "@/lib/theme";

export default function NewsCentre() {
  const { t } = useTheme();
  const [posts, setPosts] = useState(null);
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const load = async () => {
      try {
        if (!supabase) throw new Error("News is unavailable");
        const { data, error } = await supabase.from("news_posts").select("id,title,body,published_at")
          .lte("published_at", new Date().toISOString()).order("published_at", { ascending: false }).limit(50);
        if (error) throw error;
        if (active) { setPosts(data); setFailed(false); }
      } catch {
        if (active) setFailed(true);
      }
    };
    load();
    const timer = window.setInterval(load, 30000);
    return () => { active = false; window.clearInterval(timer); };
  }, [retry]);

  return <div className="touchline-public-shell min-h-screen pb-24" style={{ background: t.bg, color: t.text }}>
    <main className="mx-auto max-w-4xl space-y-4 px-3 py-5">
      <h1 className="text-2xl font-extrabold">News</h1>
      {failed && <p role="status">News could not be refreshed. <button className="font-bold underline" onClick={() => setRetry((value) => value + 1)}>Try again</button></p>}
      {!posts && !failed && <p role="status">Loading news…</p>}
      {posts?.length === 0 && !failed && <p className="rounded-2xl p-4" style={{ background: t.card }}>No news has been published yet.</p>}
      {posts?.map((post) => <article key={post.id} className="rounded-2xl p-5" style={{ background: t.card }}>
        <time className="text-sm" dateTime={post.published_at} style={{ color: t.dim }}>{new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeZone: "Africa/Accra" }).format(new Date(post.published_at))}</time>
        <h2 className="mt-1 break-words text-xl font-bold">{post.title}</h2>
        <p className="mt-3 whitespace-pre-wrap break-words leading-relaxed">{post.body}</p>
      </article>)}
    </main>
    <BottomNav t={t} active="News" />
  </div>;
}
