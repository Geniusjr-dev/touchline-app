"use client";
import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ChevronRight, Star, X } from 'lucide-react';
import { BottomNav, Crest } from '@/components/ui';
import CompetitionLink from '@/components/CompetitionLink';
import CompetitionFixtureRow from '@/components/CompetitionFixtureRow';
import { getHome } from '@/lib/db';
import { toggleFollow, useFollowing } from '@/lib/following';
import { getNews, peekNews } from '@/lib/news';
import { useTheme } from '@/lib/theme';
import { formatMatchDate } from '@/lib/match-date.mjs';
import { followedFixtures, isLiveFixture, newsForFollowing } from '@/lib/discovery.mjs';
import { competitionLabel } from '@/lib/competition-name.mjs';
import { DiscoveryHeader, DiscoveryTabs, DiscoveryState, DiscoverySkeleton, NewsStory } from '@/components/DiscoveryUI';

const sections = [['team', 'Teams', '/team/'], ['competition', 'Competitions', '/league/'], ['match', 'Saved matches', '/match/']];
let cachedFeed = null;
let previousTab = "Matches";
export default function FollowingCentre() {
  const { t } = useTheme();
  const items = useFollowing();
  const hasItems = items.length > 0;
  const [feed, setFeed] = useState(() => cachedFeed?.value || null);
  const [posts, setPosts] = useState(() => peekNews());
  const [failed, setFailed] = useState(false);
  const [newsFailed, setNewsFailed] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [retry, setRetry] = useState(0);
  const [now, setNow] = useState(() => cachedFeed?.at || 0);
  const [tab, setTab] = useState(() => previousTab);
  useEffect(() => {
    if (!hasItems) return;
    let active = true;
    const refresh = async (force = false) => {
      try {
        const data = await getHome({ force });
        if (active) { const at = Date.now(); cachedFeed = { value: data, at }; setFeed(data); setFailed(false); setNow(at); }
      } catch { if (active) setFailed(true); }
    };
    refresh(retry > 0);
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') refresh(true); }, 15000);
    const tick = window.setInterval(() => setNow(Date.now()), 1000);
    const visible = () => { if (document.visibilityState === 'visible') refresh(true); };
    document.addEventListener('visibilitychange', visible);
    return () => { active = false; clearInterval(timer); clearInterval(tick); document.removeEventListener('visibilitychange', visible); };
  }, [hasItems, retry]);
  useEffect(() => {
    if (!hasItems) return;
    let active = true;
    const refresh = () => getNews().then((data) => { if (active) { setPosts(data); setNewsFailed(false); } }).catch(() => { if (active) setNewsFailed(true); });
    refresh();
    const timer = window.setInterval(() => { if (document.visibilityState === 'visible') refresh(); }, 30000);
    return () => { active = false; clearInterval(timer); };
  }, [hasItems, retry]);
  const fixtures = followedFixtures(feed, items, now ? new Date(now).toISOString().slice(0, 10) : "");
  const stories = newsForFollowing(posts, items);
  const cardStyle = { background: "var(--tl-color-card)", borderColor: "var(--tl-color-divider)" };
  return <div className="touchline-public-shell tl-discovery-shell" style={{ background: "var(--tl-color-bg)", color: "var(--tl-color-text)" }}>
    <DiscoveryHeader title="Following" t={t}><Link href="/search" className="tl-discovery-header-action" style={{ color: "var(--tl-color-accent)" }}>Add favourites</Link></DiscoveryHeader>
    <main className="tl-discovery-width tl-discovery-main">
      <DiscoveryTabs items={['Matches', 'Favourites', 'News']} value={tab} setValue={(value) => { previousTab = value; setTab(value); }} t={t} label="Following sections"/>
      {!hasItems ? <div className="tl-discovery-state" style={{ ...cardStyle, color: "var(--tl-color-dim)" }}><Star size={32}/><strong style={{ color: "var(--tl-color-text)" }}>No favourites yet</strong><p>Follow teams and competitions to see their matches and news.</p><Link href="/search" className="tl-discovery-cta" style={{ background: "var(--tl-brand-primary)", color: "var(--tl-brand-ink)" }}>Find favourites</Link></div> : <>
        {tab === 'Matches' && <>
          {failed && <DiscoveryState t={t} retry={() => setRetry((v) => v + 1)}>Could not refresh fixtures.</DiscoveryState>}
          {!feed && !failed && <DiscoverySkeleton t={t}/>}
          {feed && !fixtures.length && <DiscoveryState t={t}>No live or upcoming matches.</DiscoveryState>}
          {!!fixtures.length && <section className="tl-discovery-card" style={cardStyle}>
            <h2 className="tl-discovery-section-title">Live and upcoming</h2>
            {fixtures.map((match) => <div key={match.id} className="tl-follow-fixture" style={{ borderColor: "var(--tl-color-divider)" }}><div className="tl-follow-fixture-meta" style={{ color: "var(--tl-color-dim)" }}><span>{match.compName || 'Match'}</span><span>{isLiveFixture(match) ? <strong className="tl-live-clock"><span className="tl-live-dot" aria-hidden="true" /> Live</strong> : formatMatchDate(match.date, { weekday: true })}</span></div><CompetitionFixtureRow match={match} teams={feed.teams || {}} t={t} now={now} first={true}/></div>)}
          </section>}
        </>}
        {tab === 'Favourites' && <>
          {saveFailed && <DiscoveryState t={t}>Could not save favourites.</DiscoveryState>}
          {sections.map(([type, title, href]) => {
            const saved = items.filter((item) => item.type === type);
            if (!saved.length) return null;
            return <section className="tl-discovery-card" style={cardStyle} key={type}><h2 className="tl-discovery-section-title">{title}</h2>
              {saved.map((item) => {
                const current = type === 'team' ? feed?.teams?.[item.id] : type === 'competition' ? feed?.competitions?.find((entry) => entry.id === item.id) : null;
                const rawName = current?.displayName || current?.name || item.name;
                const name = type === 'competition' ? competitionLabel(rawName, item.id) : rawName;
                const SavedLink = type === 'competition' ? CompetitionLink : Link;
                return <div key={item.id} className="tl-discovery-result tl-follow-item" style={{ borderColor: "var(--tl-color-divider)" }}><SavedLink {...(type === 'competition' ? { competitionId: item.id } : {})} href={href + encodeURIComponent(item.id)} className="tl-discovery-result-link">{type !== 'match' && <Crest logo={current?.logoUrl || item.logoUrl} size={32}/>}<span>{name}</span><ChevronRight size={15} style={{ color: "var(--tl-color-dim)" }}/></SavedLink><button type="button" className="tl-discovery-icon" aria-label={`Unfollow ${name}`} onClick={() => setSaveFailed(!toggleFollow(item))}><X size={18} style={{ color: "var(--tl-color-dim)" }}/></button></div>;
              })}
            </section>;
          })}
        </>}
        {tab === 'News' && <>
          {newsFailed && <DiscoveryState t={t} retry={() => setRetry((v) => v + 1)}>Could not refresh news.</DiscoveryState>}
          {!posts && !newsFailed && <DiscoverySkeleton t={t}/>}
          {posts && !stories.length && <DiscoveryState t={t}>No news from your favourites.</DiscoveryState>}
          {!!stories.length && <section className="tl-discovery-card" style={cardStyle}>{stories.map((post, i) => <NewsStory key={post.id} post={post} t={t} featured={i === 0} from="following"/>)}</section>}
        </>}
      </>}
    </main><BottomNav t={t} active="Following"/>
  </div>;
}
