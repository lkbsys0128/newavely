"use client";

import { useId, useRef, useState } from "react";
import { BookOpen, ChevronLeft, ChevronRight, ExternalLink, FileText, Music2, X, ZoomIn, ZoomOut } from "lucide-react";
import { prayerEntryLinks, type PrayerEntry } from "@/lib/prayer-meetings";
import { useLanguage } from "@/components/language-provider";
import { isBugsLyricsUrl } from "@/lib/prayer-generation";
import { parseBibleLink } from "@/lib/bible-links";
import { isPrayerImageLink } from "@/lib/prayer-image-link";

export function PrayerEntryLinks({ entry }: { entry: PrayerEntry }) {
  const { t } = useLanguage();
  const links = prayerEntryLinks(entry);
  const pages = links.filter((url) => isPrayerImageLink(url, entry.sourceModes?.[url]));
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();
  const [open, setOpen] = useState(false);
  const [page, setPage] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [failed, setFailed] = useState(false);
  const [loaded, setLoaded] = useState(false);
  function move(index: number) { setPage(index); setZoom(100); setFailed(false); setLoaded(false); }
  function close() { dialog.current?.close(); setOpen(false); }
  if (!links.length) return null;
  return <div className="prayer-entry-links">
    {links.filter((url) => !pages.includes(url)).map((url, index) => {
      const bible = parseBibleLink(url);
      const label = entry.sourceLabels?.[url]?.trim();
      const lyrics = label === "가사" || (!label && isBugsLyricsUrl(url));
      const Icon = lyrics ? FileText : bible || label === "성경 말씀" ? BookOpen : ExternalLink;
      const text = lyrics ? t("prayerLyrics") : label === "성경 말씀" ? t("prayerScripture")
        : label === "악보" ? t("prayerScore") : label === "악보 원문 (네이버 블로그)" ? t("prayerBlogScore")
        : label === "악보 원문" ? t("prayerScoreSource") : label === "악보 PDF (원문)" ? t("prayerPdfScore")
        : label === "악보 구매·이용 안내" ? t("prayerScorePurchase")
        : label || (bible ? `${bible.label} · ${t("prayerScripture")}` : `${t("prayerLink")}${links.length > 1 ? ` ${index + 1}` : ""}`);
      return <a key={url} className="prayer-source-link" href={url} target="_blank" rel="noopener noreferrer">
        <Icon size={16} aria-hidden /><span>{text}</span>
      </a>;
    })}
    {pages.length ? <>
      <button className="prayer-source-link" type="button" aria-haspopup="dialog" onClick={() => { move(0); setOpen(true); dialog.current?.showModal(); }}><Music2 size={16} aria-hidden /><span>{t("prayerScore")}{pages.length > 1 && <> · {t("prayerScorePages").replace("{count}", String(pages.length))}</>}</span></button>
      <dialog ref={dialog} className="prayer-score-dialog" aria-labelledby={headingId} onClose={() => setOpen(false)}
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        <div className="prayer-score-content">
          <header><h2 id={headingId}>{entry.detail || t("prayerScore")}</h2><button className="prayer-icon-button" type="button" title={t("close")} aria-label={t("prayerCloseScore")} onClick={close}><X size={20} /></button></header>
          <div className="prayer-score-toolbar">
            <button className="prayer-icon-button" type="button" title={t("prayerPrevPage")} aria-label={t("prayerPrevPage")} disabled={page === 0} onClick={() => move(page - 1)}><ChevronLeft size={18} /></button>
            <span aria-live="polite">{page + 1} / {pages.length}</span>
            <button className="prayer-icon-button" type="button" title={t("prayerNextPage")} aria-label={t("prayerNextPage")} disabled={page === pages.length - 1} onClick={() => move(page + 1)}><ChevronRight size={18} /></button>
            <button className="prayer-icon-button" type="button" title={t("prayerZoomOut")} aria-label={t("prayerZoomOut")} disabled={zoom === 100} onClick={() => setZoom(zoom - 25)}><ZoomOut size={18} /></button>
            <span>{zoom}%</span>
            <button className="prayer-icon-button" type="button" title={t("prayerZoomIn")} aria-label={t("prayerZoomIn")} disabled={zoom === 250} onClick={() => setZoom(zoom + 25)}><ZoomIn size={18} /></button>
          </div>
          <div className="prayer-score-stage" key={page}>
            {open && !failed ? <>
              {!loaded ? <p role="status">{t("prayerLoadingScore")}</p> : null}
              {/* Direct image embedding avoids attachment navigation and arbitrary server-side proxy requests. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={pages[page]} alt={`${entry.detail || t("prayerScore")} ${page + 1} / ${pages.length}`} referrerPolicy="no-referrer" style={{ width: `${zoom}%` }} onLoad={() => setLoaded(true)} onError={() => setFailed(true)} />
            </> : failed ? <p role="alert">{t("prayerImageError")}</p> : null}
          </div>
        </div>
      </dialog>
    </> : null}
  </div>;
}
