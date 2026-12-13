"use client";
import { useState } from "react";

export default function ProfileAvatar({ src, size = 40 }) {
  const [failed, setFailed] = useState(null);
  return <span className="tl-profile-avatar" style={{ width: size, height: size }}>
    {src && src !== failed ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={src} width={size} height={size} alt="" onError={() => setFailed(src)} />
    ) : <svg aria-hidden="true" viewBox="0 0 50 50" width="100%" height="100%"><path fill="currentColor" d="M25 7c-7 0-12 6-12 13 0 6 3 10 7 13v4c-7 2-12 7-14 13h38c-2-6-7-11-14-13v-4c4-3 7-7 7-13 0-7-5-13-12-13Z" /></svg>}
  </span>;
}
