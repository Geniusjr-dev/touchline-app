"use client";

import { useEffect, useId, useRef, useState } from "react";
import { X, ZoomIn } from "lucide-react";
import ProfileAvatar from "@/components/ProfileAvatar";
import { showPlayerPhoto } from "@/lib/player-photo-viewer.mjs";
import styles from "./PlayerPortrait.module.css";

export default function PlayerPortrait({ src, name, size = 64 }) {
  const [failedSrc, setFailedSrc] = useState(null);
  const dialogRef = useRef(null);
  const triggerRef = useRef(null);
  const releaseRef = useRef(null);
  const dialogId = useId();
  const hasPhoto = Boolean(src && src !== failedSrc);
  const playerName = name || "player";

  useEffect(() => () => releaseRef.current?.(), []);

  useEffect(() => {
    if (!hasPhoto) {
      releaseRef.current?.();
      releaseRef.current = null;
    }
  }, [hasPhoto]);

  function openPhoto() {
    if (!hasPhoto || dialogRef.current?.open) return;
    releaseRef.current?.();
    releaseRef.current = showPlayerPhoto(dialogRef.current);
  }

  function closePhoto() {
    releaseRef.current?.();
    releaseRef.current = null;
  }

  function onDialogClose() {
    if (dialogRef.current?.open) return;
    closePhoto();
    triggerRef.current?.focus({ preventScroll: true });
  }

  function onPhotoError() {
    closePhoto();
    setFailedSrc(src);
  }

  return <>
    {hasPhoto ? (
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-label={`View photo of ${playerName}`}
        aria-haspopup="dialog"
        aria-controls={dialogId}
        onClick={openPhoto}
      >
        <span className="tl-profile-avatar" style={{ width: size, height: size }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} width={size} height={size} alt="" onError={onPhotoError} />
        </span>
        <span className={styles.hint} aria-hidden="true"><ZoomIn size={13} strokeWidth={2.5} /></span>
      </button>
    ) : <ProfileAvatar size={size} />}

    <dialog
      id={dialogId}
      ref={dialogRef}
      className={styles.dialog}
      aria-modal="true"
      aria-label={`Photo of ${playerName}`}
      onClick={(event) => { if (event.target === event.currentTarget) closePhoto(); }}
      onClose={onDialogClose}
    >
      <button
        type="button"
        className={styles.close}
        aria-label="Close player photo"
        onClick={closePhoto}
      >
        <X size={24} aria-hidden="true" />
      </button>
      {hasPhoto && (
        // eslint-disable-next-line @next/next/no-img-element
        <img className={styles.photo} src={src} alt={playerName} decoding="async" onError={onPhotoError} />
      )}
    </dialog>
  </>;
}
