"use client";

import { useRef, useState } from "react";
import { Share2, Copy, QrCode, X, ArrowLeft, Maximize2, Minimize2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { buildPrayerShareLink } from "@/lib/prayer-share-link";
import { formatPrayerDate } from "@/lib/prayer-meetings";
import { IconAction } from "@/components/action-tools";
import { useLanguage } from "@/components/language-provider";

export function PrayerShare({ meetingId, eventDate }: { meetingId: string; eventDate: string }) {
  const { t } = useLanguage();
  return <PageShare eventDate={eventDate} title={t("prayer")} buildLink={(origin) => buildPrayerShareLink(origin, meetingId)} />;
}

export function BulletinShare({ eventDate }: { eventDate: string }) {
  const { t } = useLanguage();
  return <PageShare eventDate={eventDate} description={t("bulletinPermanentQr")} title={t("bulletin")} buildLink={(origin) => new URL("/bulletin", origin).href} />;
}

function PageShare({ eventDate, title, description, buildLink }: { eventDate: string; title: string; description?: string; buildLink: (origin: string) => string }) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const [url, setUrl] = useState("");
  const [qr, setQr] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  function open() {
    setUrl(buildLink(window.location.origin));
    setQr(false); setExpanded(false); setCopyState("idle");
    dialog.current?.showModal();
  }
  async function copyLink() {
    setCopyState("copying");
    try {
      await navigator.clipboard.writeText(url);
      setCopyState("copied");
    } catch {
      setCopyState("failed");
    }
  }
  return <>
    <IconAction label={t("share")} onClick={open} aria-haspopup="dialog"><Share2 size={19} aria-hidden="true" /></IconAction>
    <dialog ref={dialog} className={`prayer-share-dialog${expanded ? " is-expanded" : ""}`} aria-labelledby="prayer-share-title"
      onClick={(event) => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="prayer-share-content">
        <header className="prayer-share-header">
          <h2 id="prayer-share-title">{qr ? title : t("share")}</h2>
          <button className="prayer-icon-button" type="button" aria-label={t("close")} title={t("close")} onClick={() => dialog.current?.close()}><X size={20} /></button>
        </header>
        <p className="meta">{description || formatPrayerDate(eventDate)}</p>
        {qr ? <>
          <div className="prayer-share-qr"><QRCodeSVG value={url} size={640} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" title={t("qrLabel")} /></div>
          <div className="prayer-share-actions">
            <button className="secondary-button" type="button" onClick={() => { setQr(false); setExpanded(false); }}><ArrowLeft size={17} />{t("back")}</button>
            <button className="secondary-button" type="button" onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={17} /> : <Maximize2 size={17} />}{t(expanded ? "shrink" : "expand")}</button>
          </div>
        </> : <div className="prayer-share-options">
          <button className="secondary-button" type="button" disabled={copyState === "copying"} onClick={copyLink}><Copy size={20} />{t("copyLink")}</button>
          <button className="secondary-button" type="button" onClick={() => { setQr(true); setCopyState("idle"); }}><QrCode size={20} />{t("showQr")}</button>
        </div>}
        {copyState === "copied" ? <p className="meta" role="status">{t("linkCopied")}</p> : null}
        {copyState === "failed" ? <p className="prayer-message" role="alert">{t("copyFailed")}</p> : null}
        {qr || copyState === "failed" ? <div className="management-form"><label>{t("shareLink")}<input readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></label></div> : null}
      </div>
    </dialog>
  </>;
}
