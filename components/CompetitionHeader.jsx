"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { ChevronLeft, Trophy } from "lucide-react";
import FollowButton from "@/components/FollowButton";
import { Crest } from "@/components/ui";
import { competitionHeaderColour } from "@/lib/design-system.mjs";

export default function CompetitionHeader({ competition, seasons, seasonKey, seasonValue, onSeasonChange, followId, tabs, tab, onTabChange, t }) {
  const tabRefs = useRef({});
  const rail = useRef(null);
  useEffect(() => {
    const node = tabRefs.current[tab];
    const parent = rail.current;
    if (node && parent) {
      // Scroll just the horizontal tab rail, not the entire document.
      const offset = node.getBoundingClientRect().left - parent.getBoundingClientRect().left;
      if (offset < 0 || offset + node.offsetWidth > parent.clientWidth) {
        parent.scrollLeft += offset - (parent.clientWidth - node.offsetWidth) / 2;
      }
    }
  }, [tab]);
  return <header className="touchline-public-header tl-competition-header" style={{ background: competitionHeaderColour(competition.themeColor), color: "#FFFFFF" }}>
    <div className="tl-competition-inner">
      <div className="tl-competition-toolbar">
        <Link href="/leagues" aria-label="Back to competitions" className="tl-competition-back"><ChevronLeft size={21} /></Link>
        <select aria-label="Season" value={seasonValue} onChange={(event) => onSeasonChange(event.target.value)} className="tl-competition-season">
          {seasons.map((season) => <option key={seasonKey(season)} value={seasonKey(season)} style={{ background: "var(--tl-color-card)", color: "var(--tl-color-text)" }}>{season.label}</option>)}
        </select>
        <FollowButton type="competition" id={followId} name={competition.name} logoUrl={competition.logoUrl} className="tl-competition-follow" />
      </div>
      <div className="tl-competition-identity">
        {competition.logoUrl ? <Crest logo={competition.logoUrl} size={36} /> : <span className="tl-competition-placeholder"><Trophy size={20} aria-hidden="true" /></span>}
        <div className="min-w-0 flex-1">
          <h1 title={competition.name}>{competition.name}</h1>
          <p>{competition.country}</p>
        </div>
      </div>
      <nav ref={rail} aria-label="Competition sections" className="touchline-competition-tabs tl-competition-tabrail">
        {tabs.map((item) => <button key={item} ref={(node) => { tabRefs.current[item] = node; }} type="button" aria-pressed={tab === item} onClick={() => onTabChange(item)}>{item}</button>)}
      </nav>
    </div>
  </header>;
}
