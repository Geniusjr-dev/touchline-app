"use client";
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Newspaper } from 'lucide-react';
import { useState } from 'react';
import { newsExcerpt, safeCoverUrl } from '@/lib/discovery.mjs';
import { warmNewsArticle } from '@/lib/news';

export function DiscoveryHeader({ title, t, back, children }) {
  return <header className="tl-discovery-header" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }}>
    <div className="tl-discovery-width tl-discovery-header-inner">
      {back && <button className="tl-discovery-icon" type="button" aria-label="Go back" onClick={back}><ChevronLeft size={22}/></button>}
      <h1>{title}</h1>{children}
    </div>
  </header>;
}
export function DiscoveryTabs({ items, value, setValue, t, label }) {
  return <div className="tl-discovery-tabs" role="group" aria-label={label} style={{ background: "var(--tl-color-pill)" }}>
    {items.map((item) => <button key={item} type="button" aria-pressed={value === item} onClick={() => setValue(item)} style={{ background: value === item ? "var(--tl-color-card)" : 'transparent', color: value === item ? "var(--tl-color-text)" : "var(--tl-color-dim)" }}>{item}</button>)}
  </div>;
}
export function DiscoveryState({ t, children, retry }) {
  return <div className="tl-discovery-state" style={{ color: "var(--tl-color-dim)", background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }} role="status">{children}{retry && <button type="button" onClick={retry} style={{ color: "var(--tl-color-accent)" }}>Try again</button>}</div>;
}
export function DiscoverySkeleton({ t, rows = 3 }) {
  return <div aria-busy="true" aria-label="Loading" role="status" className="tl-discovery-card" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }}>
    {Array.from({ length: rows }, (_, i) => <div key={i} className="tl-discovery-skeleton" aria-hidden="true"><span style={{ background: "var(--tl-color-pill)" }}/><div><i style={{ background: "var(--tl-color-pill)" }}/><i style={{ background: "var(--tl-color-pill)" }}/></div></div>)}
  </div>;
}
export function NewsDate({ value, t }) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  return <time className="tl-news-date" dateTime={value} style={{ color: "var(--tl-color-dim)" }}>{new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Africa/Accra' }).format(date)}</time>;
}
export function NewsImage({ url, t, large = false }) {
  const src = safeCoverUrl(url);
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) return null;
  return <span className={`tl-news-image${large ? ' tl-news-image-large' : ''}`} style={{ background: "var(--tl-color-pill)" }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} width={large ? 640 : 120} height={large ? 360 : 90} alt="" loading={large ? 'eager' : 'lazy'} referrerPolicy="no-referrer" onError={() => setFailed(src)}/>
  </span>;
}
export function NewsStory({ post, t, featured = false, from }) {
  return <Link href={`/news/${post.id}${from === "following" ? "?from=following" : ""}`} onPointerDown={() => warmNewsArticle(post.id)} onFocus={() => warmNewsArticle(post.id)} className={`tl-news-story${featured ? ' tl-news-featured' : ''}`} style={{ borderColor: "var(--tl-color-divider)" }}>
    {featured && <NewsImage url={post.cover_image_url} t={t} large/>}
    <div className="tl-news-story-text"><div className="tl-news-meta"><NewsDate value={post.published_at} t={t}/></div><h2>{post.title}</h2>{featured && <p style={{ color: "var(--tl-color-dim)" }}>{newsExcerpt(post.body, 210)}</p>}</div>
    {!featured && <><NewsImage url={post.cover_image_url} t={t}/><ChevronRight size={16} aria-hidden="true" style={{ color: "var(--tl-color-dim)", flexShrink: 0 }}/></>}
  </Link>;
}
export function NewsEmpty({ t, children }) {
  return <DiscoveryState t={t}><Newspaper size={28} aria-hidden="true"/>{children}</DiscoveryState>;
}
