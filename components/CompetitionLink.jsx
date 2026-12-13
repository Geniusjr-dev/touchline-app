"use client";

import Link from "next/link";
import { getLeagueCentre } from "@/lib/db";

// Warm the same cache the competition page reads. Never block link navigation,
// and leave error handling and refreshes to the destination page.
export function warmCompetition(competitionId) {
  if (!competitionId || competitionId === "_none") return;
  void getLeagueCentre(competitionId).catch(() => {});
}

export default function CompetitionLink({ competitionId, href, children, ...props }) {
  const warm = () => warmCompetition(competitionId);
  return <Link {...props} href={href}
    onPointerEnter={(event) => { if (event.pointerType !== "touch") warm(); }}
    onPointerDown={warm} onFocus={warm} onClick={warm}>
    {children}
  </Link>;
}
