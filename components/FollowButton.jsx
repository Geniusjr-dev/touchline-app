"use client";

import { useState } from "react";
import { Star } from "lucide-react";
import { toggleFollow, useFollowing } from "@/lib/following";

export default function FollowButton({ type, id, name, logoUrl, iconOnly = false, style, className = "" }) {
  const items = useFollowing();
  const [failed, setFailed] = useState(false);
  if (!id) return null;
  const following = items.some((item) => item.type === type && item.id === id);
  return <button type="button" aria-pressed={following} aria-label={`Follow ${name}`}
    title={failed ? "Following could not be saved on this device" : following ? "Unfollow" : "Follow"}
    className={`inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full px-2 font-bold ${className}`}
    style={style} onClick={() => setFailed(!toggleFollow({ type, id, name, logoUrl }))}>
    <Star aria-hidden="true" size={iconOnly ? 20 : 15} fill={following ? "currentColor" : "none"} />
    {!iconOnly && (following ? "Following" : "Follow")}
    {failed && <span role="status" className="sr-only">Following could not be saved on this device.</span>}
  </button>;
}
