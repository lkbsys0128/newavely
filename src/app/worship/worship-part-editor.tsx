"use client";

import { Trash2, X } from "lucide-react";
import { useEffect, useRef } from "react";
import { useLanguage } from "@/components/language-provider";
import { worshipMeasures, splitWorshipFlowLabel, worshipFlowLimit, worshipPartLyricsTextLimit } from "@/lib/worship-song-flow";
import css from "./worship-flow-editor.module.css";

export function WorshipPartEditor({ id, label, text, lyricsLimitReached, sharedLyrics, onNumber, onText, onClose, onRemove }: {
  id: string;
  label: string;
  text: string;
  lyricsLimitReached: boolean;
  sharedLyrics: boolean;
  onNumber: (number: string) => void;
  onText: (text: string) => void;
  onClose: () => void;
  onRemove: () => void;
}) {
  const { t } = useLanguage();
  const measure = worshipMeasures(label);
  const heading = useRef<HTMLHeadingElement>(null);
  const hintId = id + "-lyrics-hint";
  const sharedId = id + "-shared-lyrics";

  useEffect(() => { heading.current?.focus(); }, []);

  return <div className={css.partEditor} role="group" aria-labelledby={id + "-label"}
    onKeyDown={event => {
      if (event.key === "Escape") {
        event.preventDefault();
        event.stopPropagation();
        onClose();
      }
    }}>
    <div className={css.partEditorHeading}>
      <h4 ref={heading} id={id + "-label"} tabIndex={-1}>{label}</h4>
      <label className={css.numberEditor}>
        {t(measure ? "musicDocBars" : "worshipMusicFlowNumber")}
        <input type="text" inputMode="numeric" maxLength={measure ? 3 : worshipFlowLimit}
          value={measure?.bars ?? splitWorshipFlowLabel(label).number}
          onChange={event => onNumber(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter") event.preventDefault();
          }} />
      </label>
      <button type="button" className={css.close} onClick={onClose}
        aria-label={t("worshipMusicFlowPartDone")}><X size={18} aria-hidden /></button>
    </div>
    <label className={css.lyricsField}>
      {t("worshipMusicPartLyrics")}
      <textarea rows={4} maxLength={worshipPartLyricsTextLimit} value={text}
        disabled={lyricsLimitReached} aria-describedby={sharedLyrics ? hintId + " " + sharedId : hintId}
        onChange={event => onText(event.target.value)} />
    </label>
    <p className={css.hint} id={hintId}>{t("worshipMusicPartLyricsHint")}</p>
    {sharedLyrics && <p className={css.hint} id={sharedId}>{t("worshipMusicPartLyricsShared")}</p>}
    {lyricsLimitReached && <p className={css.hint} role="status">{t("worshipMusicPartLyricsLimit")}</p>}
    <button type="button" className={`${css.tool} ${css.remove}`} onClick={onRemove}
      aria-label={`${t("worshipMusicFlowRemove")} · ${label}`}>
      <Trash2 size={14} aria-hidden />{t("worshipMusicFlowRemove")}
    </button>
  </div>;
}
