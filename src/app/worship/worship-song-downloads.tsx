"use client";

import { Download } from "lucide-react";
import { useId, useState, useTransition } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { worshipSongTextFile, type WorshipSongExport, type WorshipSongExportList } from "@/lib/worship-song-export";
import { downloadWorshipSong } from "./song-export-actions";
import css from "./worship-song-downloads.module.css";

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

  return <section className={css.section} aria-labelledby={heading} aria-busy={pending} lang={locale}>
    <header>
      <h2 id={heading}>{t("worshipMusicExports")}</h2>
      {source.version > 0 && <small>{t(source.ready ? "worshipMusicReady" : "worshipMusicDraft")}</small>}
    </header>
    {source.songs.length ? <>
      <ul className={css.songs}>
        {source.songs.map(({ title, downloadable }, index) => <li key={index}>
          <span>{title}</span>
          {downloadable
            ? <button type="button" className={`secondary-button ${css.download}`} disabled={pending}
                aria-label={`${title} · ${t("worshipMusicExportDownload")}`} onClick={() => download(index)}>
                <Download aria-hidden="true" size={16} />{t("worshipMusicExportDownload")}
              </button>
            : <small>{t("worshipMusicExportNoLyrics")}</small>}
        </li>)}
      </ul>
      {source.songs.some(song => song.downloadable) && <p>{t("worshipMusicExportHint")}</p>}
    </> : <p>{t("worshipMusicExportEmpty")}</p>}
    {error && <p role="alert">{t(error)}</p>}
  </section>;
}
