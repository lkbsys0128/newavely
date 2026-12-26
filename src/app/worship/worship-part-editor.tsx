"use client";

import { useEffect, useRef } from "react";
import { useLanguage } from "@/components/language-provider";
import { splitWorshipFlowLabel, worshipFlowLimit, worshipPartLyricsTextLimit } from "@/lib/worship-song-flow";
import css from "./worship-flow-editor.module.css";

export function WorshipPartEditor({ id, label, text, lyricsLimitReached, onNumber, onText, onClose }: {
  id: string;
  label: string;
  text: string;
  lyricsLimitReached: boolean;
  onNumber: (number: string) => void;
  onText: (text: string) => void;
  onClose: () => void;
}) {
  const { t } = useLanguage();
  const heading = useRef<HTMLHeadingElement>(null);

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
      <button type="button" className={css.tool} onClick={onClose}>{t("worshipMusicFlowPartDone")}</button>
    </div>
    <div className={css.numberEditor}>
      <label>
        {t("worshipMusicFlowNumber")}
        <input type="text" inputMode="numeric" maxLength={worshipFlowLimit}
          aria-describedby={id + "-label-hint"} value={splitWorshipFlowLabel(label).number}
          onChange={event => onNumber(event.target.value)}
          onKeyDown={event => {
            if (event.key === "Enter") event.preventDefault();
          }} />
      </label>
      <p className={css.hint} id={id + "-label-hint"}>{t("worshipMusicFlowLabelHint")}</p>
    </div>
    <label>
      {t("worshipMusicPartLyrics")}
      <textarea rows={5} maxLength={worshipPartLyricsTextLimit} value={text}
        disabled={lyricsLimitReached} aria-describedby={id + "-lyrics-hint"}
        onChange={event => onText(event.target.value)} />
    </label>
    <p className={css.hint} id={id + "-lyrics-hint"}>{t("worshipMusicPartLyricsHint")}</p>
    {lyricsLimitReached && <p className={css.hint} role="status">{t("worshipMusicPartLyricsLimit")}</p>}
  </div>;
}
