"use client";

import { ChevronDown, Download, FileArchive } from "lucide-react";
import { usePageControl } from "@/lib/page-return";
import { useId, useRef, useState, useTransition } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { worshipLyricSections, worshipSongTextFile, type WorshipSongExport, type WorshipSongExportList } from "@/lib/worship-song-export";
import { worshipSongZip } from "@/lib/worship-song-zip";
import { SongSequence, TrackTitle } from "./worship-sequence";
import { downloadWorshipSong, downloadWorshipSongs, readWorshipSongOrder } from "./song-export-actions";
import css from "./worship-song-downloads.module.css";

function saveFile(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function LyricOrder({ title, day, index, version, previewSongs }: {
  title: string; day: string; index: number; version: number; previewSongs?: readonly WorshipSongExport[];
}) {
  const { t } = useLanguage();
  const id = useId();
  const [expanded, setExpanded] = useState(false);
  const [pending, start] = useTransition();
  const [order, setOrder] = useState<string[]>();
  const [error, setError] = useState<MessageKey>();

  const button = useRef<HTMLButtonElement>(null);
  const requesting = useRef(false);
  usePageControl(`lyrics-${day}-${version}-${index}`, expanded, open => {
    if (open && !requesting.current && !button.current?.closest("details:not([open])")) toggle();
  });

  function toggle() {
    if (expanded || order) {
      setExpanded(!expanded);
      return;
    }
    requesting.current = true;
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
      } finally {
        requesting.current = false;
      }
    });
  }

  return <>
    <button ref={button} type="button" className={css.toggle} onClick={toggle} disabled={pending} aria-busy={pending}
      aria-expanded={expanded} aria-controls={id}
      aria-label={title + " · " + t(pending ? "worshipMusicOrderLoading" : expanded ? "worshipMusicHideOrder" : "worshipMusicShowOrder")}>
      <TrackTitle title={title} index={index} />
      <ChevronDown className={css.action} size={16} aria-hidden />
    </button>
    <div className={css.order} id={id} hidden={!expanded}>
      {expanded && order && <SongSequence parts={order} lyrics />}
    </div>
    {error && <p className={css.order} role="alert">{t(error)}</p>}
  </>;
}

export function WorshipSongDownloads({ day, source, previewSongs, embedded = false }: {
  day: string;
  source: WorshipSongExportList;
  previewSongs?: readonly WorshipSongExport[];
  embedded?: boolean;
}) {
  const { locale, t } = useLanguage();
  const heading = useId();
  const Heading = embedded ? "h3" : "h2";
  const [pending, start] = useTransition();
  const [preparing, startZip] = useTransition();
  const [error, setError] = useState<MessageKey>();
  const indices = source.songs.flatMap((song, index) => song.downloadable ? [index] : []);
  const busy = pending || preparing;

  function downloadAll() {
    setError(undefined);
    startZip(async () => {
      try {
        const result = previewSongs
          ? { songs: indices.map(index => ({ ...previewSongs[index], index })) }
          : await downloadWorshipSongs(day, indices, source.version);
        if ("error" in result) {
          setError(result.error);
          return;
        }
        const zip = worshipSongZip(result.songs);
        if (!zip) {
          setError("worshipMusicExportNoLyrics");
          return;
        }
        saveFile(zip, day + (locale === "ko" ? "_찬양가사.zip" : "_worship-lyrics.zip"));
      } catch {
        setError("worshipMusicExportFailed");
      }
    });
  }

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
        saveFile(new Blob([result.file.text], { type: "text/plain;charset=utf-8" }), result.file.filename);
      } catch {
        setError("worshipMusicExportFailed");
      }
    });
  }

  const songList = <>
      <ol className={css.songs}>
        {source.songs.map(({ title, downloadable }, index) => <li key={index}>
          {downloadable
            ? <LyricOrder title={title} day={day} index={index} version={source.version} previewSongs={previewSongs} />
            : <TrackTitle title={title} index={index} />}
          {downloadable
            ? <button type="button" className={css.download} data-ready={embedded && source.ready || undefined} disabled={busy}
                aria-label={`${title} · ${t("worshipMusicExportDownload")}`} onClick={() => download(index)}>
                <Download aria-hidden="true" size={16} />
                TXT
              </button>
            : <small>{t("worshipMusicExportNoLyrics")}</small>}
        </li>)}
      </ol>
      {indices.length > 0 && <p>{t("worshipMusicExportHint")}</p>}
  </>;

  return <section id="worship-song-files" className={css.section} data-embedded={embedded || undefined} aria-labelledby={heading} aria-busy={busy} lang={locale}>
    <header>
      <div className={css.heading}>
        <Heading id={heading}>{t(embedded ? "worshipMaterialLyrics" : "worshipMusicExports")}</Heading>
        {source.version > 0 && <small data-ready={source.ready && indices.length > 0}>{t(source.ready ? "worshipMusicReady" : "worshipMusicDraft")}{embedded && indices.length > 0 && (locale === "ko" ? ` · ${indices.length}곡 TXT` : ` · ${indices.length} TXT`)}</small>}
      </div>
      {indices.length > 0 && <button type="button" className={`secondary-button ${css.archive}`}
        data-ready={embedded && source.ready || undefined} disabled={busy} onClick={downloadAll}>
        <FileArchive aria-hidden="true" size={17} />
        {t(preparing ? "worshipMusicExportPreparing" : "worshipMusicExportAll")}
      </button>}
    </header>
    {source.songs.length ? embedded ? <details className={css.songDetails}>
      <summary><span>{t("worshipMaterialIndividualSongs")}</span><ChevronDown size={16} aria-hidden /></summary>
      {songList}
    </details> : songList : <p>{t("worshipMusicExportEmpty")}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </section>;
}
