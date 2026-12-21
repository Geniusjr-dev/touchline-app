"use client";
import { useEffect, useState } from 'react';
import { BottomNav } from '@/components/ui';
import { useTheme } from '@/lib/theme';
import { useFollowing } from '@/lib/following';
import { getNews, peekNews } from '@/lib/news';
import { newsForFollowing } from '@/lib/discovery.mjs';
import { DiscoveryHeader, DiscoveryTabs, DiscoveryState, DiscoverySkeleton, NewsStory, NewsEmpty } from '@/components/DiscoveryUI';
import Link from 'next/link';

let previousTab = "Latest";
export default function NewsCentre() {
  const { t } = useTheme();
  const following = useFollowing();
  const [posts, setPosts] = useState(() => peekNews());
  const [failed, setFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [tab, setTab] = useState(() => previousTab);
  useEffect(() => {
    let active = true;
    const load = async (force = false) => {
      try { const data = await getNews({ force }); if (active) { setPosts(data); setFailed(false); } }
      catch { if (active) setFailed(true); }
    };
    load(retry > 0);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') load(true); }, 30000);
    const onVisible = () => { if (document.visibilityState === 'visible') load(true); };
    document.addEventListener('visibilitychange', onVisible);
    return () => { active = false; clearInterval(timer); document.removeEventListener('visibilitychange', onVisible); };
  }, [retry]);
  const shown = tab === 'Following' ? newsForFollowing(posts, following) : posts || [];
  return <div className="touchline-public-shell tl-discovery-shell" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
    <DiscoveryHeader title="News" t={t}/>
    <main className="tl-discovery-width tl-discovery-main">
      <DiscoveryTabs items={['Latest', 'Following']} value={tab} setValue={(value) => { previousTab = value; setTab(value); }} t={t} label="News feed"/>
      {failed && <DiscoveryState t={t} retry={() => setRetry((v) => v + 1)}>Could not refresh news.</DiscoveryState>}
      {!posts && !failed && <DiscoverySkeleton t={t}/>}
      {posts && !shown.length && <NewsEmpty t={t}>{tab === 'Following' ? <>No news from your favourites. <Link style={{ color: "var(--tl-color-accent)" }} href="/search">Find teams and competitions</Link></> : 'No news published.'}</NewsEmpty>}
      {!!shown.length && <section className="tl-discovery-card" style={{ background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" }} aria-label="News articles">{shown.map((post, i) => <NewsStory key={post.id} post={post} t={t} featured={i === 0}/>)}</section>}
    </main><BottomNav t={t} active="News"/>
  </div>;
}
