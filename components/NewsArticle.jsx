"use client";
import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { BottomNav } from '@/components/ui';
import CompetitionLink from '@/components/CompetitionLink';
import { useTheme } from '@/lib/theme';
import { getNewsArticle, peekNewsArticle } from '@/lib/news';
import { DiscoveryHeader, DiscoverySkeleton, DiscoveryState, NewsDate, NewsImage } from '@/components/DiscoveryUI';

export default function NewsArticle({ id, backHref = "/news" }) {
  const router = useRouter();
  const { t } = useTheme();
  const [data, setData] = useState(() => peekNewsArticle(id));
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    getNewsArticle(id, { force: retry > 0 }).then((value) => { if (active) { setData(value); setFailed(false); } }).catch(() => { if (active) setFailed(true); });
    return () => { active = false; };
  }, [id, retry]);
  const post = data?.post;
  return <div className="touchline-public-shell tl-discovery-shell" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
    <DiscoveryHeader title="News" t={t} back={() => router.push(backHref)}/>
    <main className="tl-discovery-width tl-discovery-main">
      {failed && <DiscoveryState t={t} retry={() => setRetry((v) => v + 1)}>Could not load the article.</DiscoveryState>}
      {!data && !failed && <DiscoverySkeleton t={t}/>}
      {data && !post && <DiscoveryState t={t}>This article is unavailable. <Link href="/news" style={{ color: "var(--tl-color-accent)" }}>Back to news</Link></DiscoveryState>}
      {post && <article className="tl-discovery-card tl-news-article" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }}><NewsDate value={post.published_at} t={t}/><h1>{post.title}</h1><NewsImage url={post.cover_image_url} t={t} large/><div className="tl-news-body">{post.body}</div>
        {(post.team_id || post.competition_id) && <div className="tl-news-related" style={{ borderColor: "var(--tl-color-divider)", color: "var(--tl-color-accent)" }}>{post.team_id && <Link href={`/team/${post.team_id}`}>View team</Link>}{post.competition_id && <CompetitionLink competitionId={post.competition_id} href={`/league/${post.competition_id}`}>View competition</CompetitionLink>}</div>}
      </article>}
    </main><BottomNav t={t} active="News"/>
  </div>;
}
