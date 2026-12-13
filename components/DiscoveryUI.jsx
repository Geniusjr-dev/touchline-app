"use client";
import Link from 'next/link';
import { ChevronLeft, ChevronRight, Newspaper } from 'lucide-react';
import { useState } from 'react';
import { newsExcerpt, safeCoverUrl } from '@/lib/discovery.mjs';
import { warmNewsArticle } from '@/lib/news';

export function DiscoveryHeader({ title, t, back, children }) {
  return <header className="tl-discovery-header" style={{ background: t.card, borderColor: t.divider }}>
    <div className="tl-discovery-width tl-discovery-header-inner">
      {back && <button className="tl-discovery-icon" type="button" aria-label="Go back" onClick={back}><ChevronLeft size={22}/></button>}
      <h1>{title}</h1>{children}
    </div>
  </header>;
}
export function DiscoveryTabs({ items, value, setValue, t, label }) {
  return <div className="tl-discovery-tabs" role="group" aria-label={label} style={{ background: t.pill }}>
    {items.map((item) => <button key={item} type="button" aria-pressed={value === item} onClick={() => setValue(item)} style={{ background: value === item ? t.card : 'transparent', color: value === item ? t.text : t.dim }}>{item}</button>)}
  </div>;
}
export function DiscoveryState({ t, children, retry }) {
  return <div className="tl-discovery-state" style={{ color: t.dim, background: t.card, borderColor: t.divider }} role="status">{children}{retry && <button type="button" onClick={retry} style={{ color: t.accent }}>Try again</button>}</div>;
}
export function DiscoverySkeleton({ t, rows = 3 }) {
  return <div aria-busy="true" aria-label="Loading" role="status" className="tl-discovery-card" style={{ background: t.card, borderColor: t.divider }}>
    {Array.from({ length: rows }, (_, i) => <div key={i} className="tl-discovery-skeleton" aria-hidden="true"><span style={{ background: t.pill }}/><div><i style={{ background: t.pill }}/><i style={{ background: t.pill }}/></div></div>)}
  </div>;
}
export function NewsDate({ value, t }) {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return null;
  return <time className="tl-news-date" dateTime={value} style={{ color: t.dim }}>{new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeZone: 'Africa/Accra' }).format(date)}</time>;
}
export function NewsImage({ url, t, large = false }) {
  const src = safeCoverUrl(url);
  const [failed, setFailed] = useState(null);
  if (!src || failed === src) return null;
  return <span className={`tl-news-image${large ? ' tl-news-image-large' : ''}`} style={{ background: t.pill }}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={src} alt="" loading={large ? 'eager' : 'lazy'} referrerPolicy="no-referrer" onError={() => setFailed(src)}/>
  </span>;
}
export function NewsStory({ post, t, featured = false, from }) {
  return <Link href={`/news/${post.id}${from === "following" ? "?from=following" : ""}`} onPointerDown={() => warmNewsArticle(post.id)} onFocus={() => warmNewsArticle(post.id)} className={`tl-news-story${featured ? ' tl-news-featured' : ''}`} style={{ borderColor: t.divider }}>
    {featured && <NewsImage url={post.cover_image_url} t={t} large/>}
    <div className="tl-news-story-text"><div className="tl-news-meta">{featured && <span style={{ color: t.accent }}>Latest story</span>}<NewsDate value={post.published_at} t={t}/></div><h2>{post.title}</h2>{featured && <p style={{ color: t.dim }}>{newsExcerpt(post.body, 210)}</p>}</div>
    {!featured && <><NewsImage url={post.cover_image_url} t={t}/><ChevronRight size={16} aria-hidden="true" style={{ color: t.dim, flexShrink: 0 }}/></>}
  </Link>;
}
export function NewsEmpty({ t, children }) {
  return <DiscoveryState t={t}><Newspaper size={28} aria-hidden="true"/>{children}</DiscoveryState>;
}
