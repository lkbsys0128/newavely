"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowRight, CheckCircle2, Download, ExternalLink, Pencil } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Week } from "@/lib/weekly-worship";
import { adsConfirmed } from "@/lib/worship-materials";
import { downloadOriginal } from "@/lib/sermon-originals";
import type { MessageKey } from "@/lib/i18n";
import type { WorshipSongExport, WorshipSongExportList } from "@/lib/worship-song-export";
import type { MaterialFiles } from "./material-files";
import type { ExportKind } from "./announcements/material-export";
import { WorshipSongDownloads } from "./worship-song-downloads";
import css from "./worship-material-downloads.module.css";

type Props = {
  week: Week;
  files?: MaterialFiles;
  songExports?: WorshipSongExportList;
  previewSongs?: readonly WorshipSongExport[];
  studioHref?: string;
  hasAdsReviewRow: boolean;
  preview: boolean;
  beforeNavigate: (event: { preventDefault: () => void }) => void;
};

function Status({ ready, label }: { ready: boolean; label: string }) {
  return <p className={css.status} data-ready={ready}>{ready && <CheckCircle2 size={15} aria-hidden />}{label}</p>;
}

export function WorshipMaterialDownloads({ week, files, songExports, previewSongs, studioHref, hasAdsReviewRow, preview, beforeNavigate }: Props) {
  const { t } = useLanguage();
  const confirmed = adsConfirmed(week);
  const sermon = files?.sermon;
  const ready = confirmed && Boolean(files?.deck);
  const [busy, setBusy] = useState<"pdf" | ExportKind>();
  const [percent, setPercent] = useState(0);
  const [message, setMessage] = useState<{ kind: "pdf" | ExportKind; key: MessageKey; error?: boolean }>();
  const active = useRef<AbortController | null>(null);
  useEffect(() => () => active.current?.abort(), []);
  const videoHref = studioHref?.replace("#approved-slides", "#pre-service-video-heading");
  const deckStatus = !confirmed ? "worshipMaterialAwaitingAds" : files?.deckFailed ? "worshipMaterialCheckFailed"
    : ready ? "worshipMaterialReady" : !studioHref ? "worshipMaterialStudioUnavailable" : "worshipMaterialReviewPending";
  async function get(kind: "pdf" | ExportKind) {
    if (active.current) return;
    const controller = new AbortController();
    active.current = controller;
    setBusy(kind);
    setPercent(0);
    setMessage(undefined);
    try {
      if (kind === "pdf" && sermon) await downloadOriginal(sermon, "manuscript", week.day);
      else if (kind !== "pdf" && confirmed && files?.deck) {
        const { exportTeamMaterial } = await import("./announcements/material-export");
        await exportTeamMaterial(week.day, files.deck.revision, files.deck.copy, kind, controller.signal, setPercent);
      } else return;
      setMessage({ kind, key: "worshipMaterialDownloadRequested" });
    } catch (error) {
      const key = controller.signal.aborted ? "preServiceCancelled" : kind === "pdf" ? "pdfGetFailed" :
        error instanceof Error && error.message === "unsupported" ? "preServiceUnsupported" :
        error instanceof Error && (error.message === "changed" || error.message === "denied") ? "slideChanged" : "worshipMaterialDownloadFailed";
      setMessage({ kind, key, error: !controller.signal.aborted });
    } finally { active.current = null; setBusy(undefined); }
  }
  function feedback(kind: "pdf" | ExportKind) {
    return <>
      {busy === kind && <div className={css.feedback} role="status">
        {t("worshipMaterialPreparing")}{kind !== "pdf" && " · " + percent + "%"}
        {kind !== "pdf" && <button className={css.action} onClick={() => active.current?.abort()} type="button">{t("worshipMaterialCancel")}</button>}
      </div>}
      {message?.kind === kind && <p className={css.feedback} role={message.error ? "alert" : "status"}>{t(message.key)}</p>}
    </>;
  }
  return <section id="worship-material-files" className={css.section} aria-labelledby="worship-material-heading">
    <h2 id="worship-material-heading">{t("worshipMaterialDownloads")}</h2>
    <div className={css.row}>
      <div className={css.detail}>
        <h3>{t("worshipMaterialSermon")} <small>PDF</small></h3>
        <Status ready={!!sermon} label={t(sermon ? "worshipMaterialReady" : files?.sermonFailed ? "worshipMaterialCheckFailed" : "worshipMaterialOriginalMissing")} />
      </div>
      {sermon && <button type="button" className={css.primary} disabled={!!busy} onClick={() => get("pdf")}>
        <Download size={17} aria-hidden />{t("worshipMaterialPdf")}
      </button>}
      {feedback("pdf")}
    </div>
    <div className={css.lyrics}>
      {songExports ? <WorshipSongDownloads key={`${week.day}:${songExports.version}`} day={week.day}
        source={songExports} previewSongs={previewSongs} embedded /> : <>
        <h3>{t("worshipMaterialLyrics")}</h3><p>{t("worshipMaterialLyricsUnavailable")}</p>
      </>}
    </div>
    <div className={css.row}>
      <div className={css.detail}>
        <h3>{t("wwAdSlides")} <small>PNG / ZIP</small></h3>
        <Status ready={ready} label={t(deckStatus)} />
      </div>
      <div className={css.actions}>
        {ready && <button type="button" className={css.primary} disabled={!!busy} onClick={() => get("png")}>
          <Download size={17} aria-hidden />{t("worshipMaterialPng")}
        </button>}
        {studioHref ? <Link className={css.action} href={studioHref} prefetch={false} onNavigate={beforeNavigate}>
          <Pencil size={15} aria-hidden />{t("worshipMaterialEdit")}
        </Link> : hasAdsReviewRow && !confirmed ? <a className={css.action} href="#prep-ads">
          {t("wwReviewAdsAction")}<ArrowRight size={16} aria-hidden />
        </a> : null}
        {!ready && week.materials?.folder && week.links?.adSlides && <a className={css.action} href={week.links.adSlides}
          target="_blank" rel="noopener noreferrer">{t("worshipMaterialDrive")}<ExternalLink size={15} aria-hidden /></a>}
      </div>
      {feedback("png")}
    </div>
    <div className={css.row}>
      <div className={css.detail}>
        <h3>{t("worshipMaterialVideo")} <small>MP4</small></h3>
        <Status ready={ready} label={t(ready ? "worshipMaterialVideoReady" : deckStatus)} />
        <p>{t("worshipMaterialVideoFormat")}</p>
      </div>
      <div className={css.actions}>
        {ready && <button type="button" className={css.primary} disabled={!!busy} onClick={() => get("mp4")}>
          <Download size={17} aria-hidden />{t("worshipMaterialMp4")}
        </button>}
        {videoHref && <Link href={videoHref} className={css.action} prefetch={false} onNavigate={beforeNavigate}>
          <Pencil size={15} aria-hidden />{t("worshipMaterialEdit")}
        </Link>}
      </div>
      {feedback("mp4")}
    </div>
    {preview && <p className={css.note}>{t("worshipMaterialPreview")}</p>}
  </section>;
}
