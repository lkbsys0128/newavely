"use client";

import { ChevronDown, Download } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { worshipLyricSections, worshipSongTextFile, type WorshipSongExport, type WorshipSongExportList } from "@/lib/worship-song-export";
import { SongSequence, TrackTitle } from "./worship-sequence";
import { downloadWorshipSong, readWorshipSongOrder } from "./song-export-actions";
import css from "./worship-song-downloads.module.css";

function LyricOrder({ title, day, index, version, previewSongs }: {
  title: string; day: string; index: number; version: number; previewSongs?: readonly WorshipSongExport[];
}) {
  const { t } = useLanguage();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [pending, start] = useTransition();
  const [order, setOrder] = useState<string[]>();
  const [error, setError] = useState<MessageKey>();

  function toggle() {
    if (expanded || order) {
      setExpanded(!expanded);
      return;
    }
    setError(undefined);
    start(async () => {
      try {
        const result = previewSongs
          ? { order: worshipLyricSections(previewSongs[index]).map(section => section.label) }
          : await readWorshipSongOrder(day, index, version);
        if ("error" in result) {
          setError(result.error === "worshipMusicExportFailed" ? "worshipMusicOrderError" : result.error);
          return;
        }
        setOrder(result.order);
        setExpanded(true);
      } catch {
        setError("worshipMusicOrderError");
      }
    });
  }

  return <>
    <button type="button" className={css.toggle} onClick={toggle} disabled={pending} aria-busy={pending}
      aria-expanded={expanded} aria-controls={id}>
      <TrackTitle title={title} index={index} />
      <span className={css.action}>
        {t(pending ? "worshipMusicOrderLoading" : expanded ? "worshipMusicHideOrder" : "worshipMusicShowOrder")}
        <ChevronDown size={14} aria-hidden />
      </span>
    </button>
    <div className={css.order} id={id} hidden={!expanded}>
      {expanded && order && <SongSequence parts={order} lyrics />}
    </div>
    {error && <p className={css.order} role="alert">{t(error)}</p>}
  </>;
}

export function WorshipSongDownloads({ day, source, previewSongs }: {
  day: string;
  source: WorshipSongExportList;
  previewSongs?: readonly WorshipSongExport[];
}) {
  const { locale, t } = useLanguage();
  const heading = useId();
  const [pending, start] = useTransition();
  const [error, setError] = useState<MessageKey>();

  function download(index: number) {
    setError(undefined);
    start(async () => {
      try {
        const result = previewSongs ? { file: worshipSongTextFile(previewSongs[index], index) }
          : await downloadWorshipSong(day, index, source.version);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        if (!result.file) {
          setError("worshipMusicExportNoLyrics");
          return;
        }
        const url = URL.createObjectURL(new Blob([result.file.text], { type: "text/plain;charset=utf-8" }));
        const link = document.createElement("a");
        link.href = url;
        link.download = result.file.filename;
        document.body.append(link);
        link.click();
        link.remove();
        window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      } catch {
        setError("worshipMusicExportFailed");
      }
    });
  }

  return <section id="worship-song-files" className={css.section} aria-labelledby={heading} aria-busy={pending} lang={locale}>
    <header>
      <h2 id={heading}>{t("worshipMusicExports")}</h2>
      {source.version > 0 && <small data-ready={source.ready}>{t(source.ready ? "worshipMusicReady" : "worshipMusicDraft")}</small>}
    </header>
    {source.songs.length ? <>
      <ol className={css.songs}>
        {source.songs.map(({ title, downloadable }, index) => <li key={index}>
          {downloadable
            ? <LyricOrder title={title} day={day} index={index} version={source.version} previewSongs={previewSongs} />
            : <TrackTitle title={title} index={index} />}
          {downloadable
            ? <button type="button" className={css.download} disabled={pending}
                aria-label={`${title} · ${t("worshipMusicExportDownload")}`} onClick={() => download(index)}>
                <Download aria-hidden="true" size={16} />
                <span className={css.fullLabel}>{t("worshipMusicExportDownload")}</span>
                <span className={css.shortLabel}>TXT</span>
              </button>
            : <small>{t("worshipMusicExportNoLyrics")}</small>}
        </li>)}
      </ol>
      {source.songs.some(song => song.downloadable) && <p>{t("worshipMusicExportHint")}</p>}
    </> : <p>{t("worshipMusicExportEmpty")}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </section>;
}
