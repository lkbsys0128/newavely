"use client";

import Link from "next/link";
import { ArrowRight, ExternalLink } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { Week } from "@/lib/weekly-worship";
import { adsConfirmed } from "@/lib/worship-materials";
import { worshipSlideFile, worshipTaskProgress } from "@/lib/worship-progress";
import type { WorshipSongExport, WorshipSongExportList } from "@/lib/worship-song-export";
import { WorshipSongDownloads } from "./worship-song-downloads";
import css from "./worship-material-downloads.module.css";

type Props = {
  week: Week;
  songExports?: WorshipSongExportList;
  previewSongs?: readonly WorshipSongExport[];
  studioHref?: string;
  adsHref?: string;
  preview: boolean;
  beforeNavigate: (event: { preventDefault: () => void }) => void;
};

// Reuse the authenticated week payload, Drive folder links and lyrics
// manifest. A file-check hash is not a Drive file ID or a download URL.
export function WorshipMaterialDownloads({ week, songExports, previewSongs, studioHref, adsHref, preview, beforeNavigate }: Props) {
  const { t } = useLanguage();
  const confirmed = adsConfirmed(week);
  const sermonFile = worshipSlideFile(week, "sermonSlides");
  const adsFile = worshipSlideFile(week, "adSlides");
  const sermonDrive = week.materials?.folder && week.links?.sermonSlides;
  const adsDrive = week.materials?.folder && week.links?.adSlides;
  const approvedSermon = worshipTaskProgress(week, "sermonSlides") === "done";
  const approvedAds = worshipTaskProgress(week, "adSlides") === "done";
  const exportHref = studioHref?.replace("#approved-slides", "#slide-export");
  const videoHref = studioHref?.replace("#approved-slides", "#pre-service-video-heading");
  return <section id="worship-material-files" className={css.section} aria-labelledby="worship-material-heading">
    <h2 id="worship-material-heading">{t("worshipMaterialDownloads")}</h2>
    <div className={css.row}>
      <div className={css.detail}>
        <h3>{t("worshipMaterialSermon")}</h3>
        <p data-ready={approvedSermon}>{t(approvedSermon ? "wwSlideReviewed" : sermonFile)}</p>
        {!approvedSermon && sermonFile === "wwSlideFileUploaded" && <p>{t("wwSlideReviewPending")}</p>}
      </div>
      {sermonDrive && <a className={css.action} href={sermonDrive} target="_blank" rel="noopener noreferrer"
        aria-label={t("worshipMaterialSermon") + " · " + t("worshipMaterialDrive")}>
        {t("worshipMaterialDrive")}<ExternalLink size={15} aria-hidden />
      </a>}
    </div>
    <div className={css.lyrics}>
      {songExports ? <WorshipSongDownloads key={`${week.day}:${songExports.version}`} day={week.day}
        source={songExports} previewSongs={previewSongs} embedded /> : <>
        <h3>{t("worshipMaterialLyrics")}</h3>
        <p>{t("worshipMaterialLyricsUnavailable")}</p>
      </>}
    </div>
    <div className={css.row}>
      <div className={css.detail}>
        <h3>{t("wwAdSlides")}</h3>
        <p data-ready={approvedAds}>{t(!confirmed ? "worshipMaterialAwaitingAds" : approvedAds ? "wwSlideReviewed" : adsFile)}</p>
        {confirmed && !approvedAds && adsFile === "wwSlideFileUploaded" && <p>{t("wwSlideReviewPending")}</p>}
      </div>
      <div className={css.actions}>
        {adsDrive && <a className={css.action} href={adsDrive} target="_blank" rel="noopener noreferrer"
          aria-label={t("wwAdSlides") + " · " + t("worshipMaterialDrive")}>
          {t("worshipMaterialDrive")}<ExternalLink size={15} aria-hidden />
        </a>}
        {studioHref ? <Link className={css.action} href={confirmed && exportHref ? exportHref : studioHref} prefetch={false} onNavigate={beforeNavigate}>
          {t(confirmed ? "worshipMaterialPng" : "slideHead")}<ArrowRight size={16} aria-hidden />
        </Link> : adsHref && !confirmed ? <Link className={css.action} href={adsHref} prefetch={false} onNavigate={beforeNavigate}>
          {t("wwReviewAdsAction")}<ArrowRight size={16} aria-hidden />
        </Link> : null}
      </div>
    </div>
    <div className={css.row}>
      <div className={css.detail}>
        <h3>{t("worshipMaterialVideo")}</h3>
        <p>{t("worshipMaterialVideoFormat")}</p>
        <p>{t(!confirmed ? "worshipMaterialAwaitingAds" : studioHref ? "worshipMaterialVideoLocal" : "worshipMaterialStudioUnavailable")}</p>
      </div>
      {confirmed && videoHref && <Link className={css.action} href={videoHref} prefetch={false} onNavigate={beforeNavigate}>
        {t("worshipMaterialMp4")}<ArrowRight size={16} aria-hidden />
      </Link>}
    </div>
    {preview && <p className={css.note}>{t("worshipMaterialPreview")}</p>}
  </section>;
}
