"use client";

import { useLanguage } from "@/components/language-provider";
import { trackUrl } from "@/lib/praise-playlist";
import type { WorshipArchiveVersion } from "@/lib/worship-song-archive";
import styles from "./worship-archive-picker.module.css";

export function ArchiveLinks({ version, preview }: { version: WorshipArchiveVersion; preview?: boolean }) {
  const { locale } = useLanguage();
  const { track, day } = version;
  if (!track) return null;
  return <div className={styles.listening}>
    <a href={preview ? undefined : trackUrl(track)} aria-disabled={preview || undefined} target="_blank" rel="noopener noreferrer">
      {track.videoId ? "YouTube" : [track.artist, locale === "ko" ? "YouTube 검색" : "YouTube search"].filter(Boolean).join(" · ")} ↗
    </a>
    <a href={(preview ? "/worship/preview/praise" : "/praise") + "?date=" + day} target="_blank" rel="noopener noreferrer">
      {locale === "ko" ? "주일 플레이리스트" : "Sunday playlist"} ↗
    </a>
  </div>;
}
