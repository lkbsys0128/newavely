"use client";

import { ArrowUpRight, ChevronRight, Pause } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { worshipSongTitle } from "@/lib/worship-music";
import { groupWorshipParts, worshipMeasures, worshipPartTone } from "@/lib/worship-song-flow";
import css from "./worship-sequence.module.css";

export function TrackTitle({ title, index, songKey }: { title: string; index: number; songKey?: string }) {
  const { t } = useLanguage();
  const name = worshipSongTitle(title) || title;
  return <span className={css.title}>
    <span className={css.number}>{String(index + 1).padStart(2, "0")}</span>
    <strong>{name !== title && <span className={css.after}>{t("worshipMusicPostSermon")}</span>}{name}</strong>
    {songKey && <span className={css.key}>Key {songKey}</span>}
  </span>;
}

export function SongSequence({ parts, lyrics = false }: { parts: readonly string[]; lyrics?: boolean }) {
  const { t, locale } = useLanguage();
  const groups = groupWorshipParts(parts);
  return <ol className={css.sequence} aria-label={t(lyrics ? "worshipMusicFileOrder" : "worshipMusicFlow")}>
    {groups.map(({ label, count }, i) => {
      const measure = worshipMeasures(label);
      const tone = worshipPartTone(label);
      const Cue = measure ? Pause : ArrowUpRight;
      return <li key={i}>
        <span className={css.tone} data-tone={tone}>
          {tone === "cue" && <Cue size={14} aria-hidden />}
          <span>{measure?.name ?? label}</span>
          {measure?.bars && <span className={css.value}>
            {measure.bars}{locale === "ko" ? t("musicDocUnit") : measure.bars === "1" ? " bar" : " bars"}
          </span>}
          {count > 1 && <span className={css.repeat}>×{count}</span>}
        </span>
        {i < groups.length - 1 && (
          <ChevronRight className={css.next} size={12} viewBox="4 4 16 16" strokeWidth={2.5} aria-hidden />
        )}
      </li>;
    })}
  </ol>;
}
