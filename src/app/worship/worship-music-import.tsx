"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { mergeMusicImport, type MusicImport } from "@/lib/worship-music-import";
import type { WorshipSong } from "@/lib/worship-music";
import { splitWorshipFlow, worshipMeasures } from "@/lib/worship-song-flow";
import css from "./worship-music.module.css";

export function SongSequence({ flow }: {flow: string}) {
  const {t, locale} = useLanguage();
  return <p className={css.sequence}>{splitWorshipFlow(flow).map((part, i) => {
    const measure = worshipMeasures(part);
    return <span key={i}>
      {i > 0 && <span aria-hidden> → </span>}
      {measure?.name ?? part}
      {measure?.bars && <small> {measure.bars}{locale === "ko" ? "" : " "}{t("musicDocUnit")}</small>}
    </span>;
  })}</p>;
}

export function MusicImportReview({source, existing, memo, apply, cancel}: {
  source: MusicImport; existing: WorshipSong[]; memo: string; apply: (songs: WorshipSong[], memo: string) => void; cancel: () => void;
}) {
  const { t } = useLanguage();
  const [replace, setReplace] = useState(false);
  const [excluded, setExcluded] = useState<number[]>([]);
  const [includeLeader, setIncludeLeader] = useState(false);
  const notes = [memo, source.leader].filter(Boolean).join("\n");
  const offerLeader = source.leader && notes.length <= 1000 && !/^인도\s*[:：]/m.test(memo);
  const result = mergeMusicImport(existing, source.songs, replace);
  const close = <button type="button" className={css.dismiss} onClick={cancel}>{t("musicDocClose")}</button>;
  if (!result) return <div role="alert">{t("musicDocLimit")} {close}</div>;
  const selected = result.songs.filter((_,i)=>!excluded.includes(i));
  const identical = !includeLeader && selected.length === existing.length && selected.every((s, i) => existing[i]?.title === s.title && existing[i].flow === s.flow &&
    s.partLyrics?.length === existing[i].partLyrics?.length &&
    s.partLyrics?.every(p => existing[i].partLyrics?.some(old => old.label===p.label && old.text===p.text)) !== false);
  return <section className={css.review} aria-label={t("musicDocSync")}>
    <p>{t("musicDocHelp")}</p>
    {offerLeader && <label className={css.replace}>
      <input type="checkbox" checked={includeLeader} onChange={e=>setIncludeLeader(e.target.checked)}/>
      {source.leader} · {t("musicDocLeader")}
    </label>}
    {result.retained > 0 && <p>{t("musicDocRetain")}</p>}
    <ol className={css.songs}>
      {result.songs.map((song,i) => {
        const before = existing.find(s=>s.title===song.title);
        const retained = i >= source.songs.length;
        return <li key={i}>
          <div className={css.track}><span>{i+1}.</span><strong>{song.title}</strong>
            <small>{t(retained ? "musicDocLocal" : !before ? "musicDocNew" :
              before.flow===song.flow ? "musicDocSame" : "musicDocUpdated")}</small>
          </div>
          <SongSequence flow={song.flow}/>
          {before?.flow && before.flow !== song.flow && <details className={css.detail}>
            <summary>{t("musicDocBefore")}</summary><SongSequence flow={before.flow}/>
          </details>}
          {retained && <label className={css.replace}>
            <input type="checkbox" checked={!excluded.includes(i)} aria-label={t("musicDocKeep")+" · "+song.title}
              onChange={e=>setExcluded(e.target.checked ? excluded.filter(n=>n!==i) : [...excluded,i])}/>
            {t("musicDocKeep")}
          </label>}
          {!retained && <small>{t("musicDocLyrics")} · {source.songs[i].partLyrics?.length ?? 0}</small>}
          {source.review.includes(i) && <p role="alert">{t("musicDocCheck")}</p>}
        </li>;
      })}
    </ol>
    {result.conflicts > 0 && <label className={css.replace}>
      <input type="checkbox" checked={replace} onChange={event=>setReplace(event.target.checked)}/>
      {t("musicDocReplace")} ({result.conflicts})
    </label>}
    {identical && !result.conflicts && !result.retained && <p role="status">{t("musicDocIdentical")}</p>}
    <div className={css.actions}>
      {close}
      {!identical && <button type="button" className={`primary-button ${css.textButton}`}
        onClick={()=>apply(selected, includeLeader ? notes : memo)}>{t("musicDocApply")}</button>}
    </div>
  </section>;
}
