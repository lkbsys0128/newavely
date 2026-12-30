"use client";

import { useId, useRef, useState } from "react";
import { Share2, Copy, QrCode, X, ArrowLeft, Maximize2, Minimize2, Smartphone, Link2 } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { prayerShareLink } from "@/lib/prayer-share-link";
import { IconAction } from "@/components/action-tools";
import { useLanguage } from "@/components/language-provider";
import { nativeShareAvailable, shareWithDevice } from "@/lib/share-actions";

export function PrayerShare({ text }: { text?: string } = {}) {
  const { t } = useLanguage();
  return <PageShare description={t("prayerPermanentShare")} title={t("prayer")} text={text} buildLink={() => prayerShareLink} showQr />;
}

export function BulletinShare({ text }: { text?: string } = {}) {
  const { t } = useLanguage();
  return <PageShare description={t("bulletinPermanentQr")} title={t("bulletin")} text={text} buildLink={(origin) => new URL("/bulletin", origin).href} showQr />;
}

// Explicitly supplied content and links only: never scrape the DOM or use the current URL.
export function PageShare({ title, description, buildLink, text, showQr = false, labelled = false, label, className = "", disabled = false }: {
  title: string; description?: string; buildLink?: (origin: string) => string; text?: string;
  showQr?: boolean; labelled?: boolean; label?: string; className?: string; disabled?: boolean;
}) {
  const { t } = useLanguage();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  const [url, setUrl] = useState("");
  const [qr, setQr] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [supported, setSupported] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  const [copyKind, setCopyKind] = useState<"link" | "text">("link");
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const value = text?.trim() || "";
  const triggerLabel = label || t("share");
  const shareData = (link: string): ShareData => ({ title, ...(value ? { text: value } : {}), ...(link ? { url: link } : {}) });
  function open() {
    const link = buildLink?.(window.location.origin) || "";
    setUrl(link);
    setSupported(nativeShareAvailable(navigator, shareData(link)));
    setQr(false); setExpanded(false); setCopyState("idle"); setShareFailed(false);
    dialog.current?.showModal();
  }
  async function copy(kind: "link" | "text") {
    if (busy.current) return;
    const copyValue = kind === "link" ? url : value;
    if (!copyValue) return;
    busy.current = true;
    setCopyKind(kind); setCopyState("copying"); setShareFailed(false);
    try {
      await navigator.clipboard.writeText(copyValue);
      setCopyState("copied");
    } catch { setCopyState("failed"); }
    finally { busy.current = false; }
  }
  async function share() {
    if (busy.current) return;
    busy.current = true;
    setSharing(true); setCopyState("idle"); setShareFailed(false);
    try {
      const result = await shareWithDevice(navigator, shareData(url));
      if (result === "shared") dialog.current?.close();
      if (result === "unavailable" || result === "failed") setShareFailed(true);
    } finally { busy.current = false; setSharing(false); }
  }
  if (!buildLink && !value) return null;
  return <>
    {labelled ? <button type="button" className={`secondary-button ${className}`} aria-label={`${triggerLabel} · ${title}`} aria-haspopup="dialog" disabled={disabled} onClick={open}><Share2 size={17} aria-hidden />{triggerLabel}</button>
      : <IconAction className={className} label={`${triggerLabel} · ${title}`} disabled={disabled} onClick={open} aria-haspopup="dialog"><Share2 size={19} aria-hidden="true" /></IconAction>}
    <dialog ref={dialog} className={`prayer-share-dialog${expanded ? " is-expanded" : ""}`} aria-labelledby={id}
      onCancel={event => { if (busy.current) event.preventDefault(); }}
      onClick={(event) => { if (!busy.current && event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="prayer-share-content">
        <header className="prayer-share-header">
          <h2 id={id} style={{ minWidth: 0, overflowWrap: "anywhere" }}>{qr ? title : `${t("share")} · ${title}`}</h2>
          <button className="prayer-icon-button" style={{ flexShrink: 0 }} type="button" aria-label={t("close")} title={t("close")} disabled={sharing || copyState === "copying"} onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
        </header>
        {description && <p className="meta">{description}</p>}
        {qr ? <>
          <div className="prayer-share-qr"><QRCodeSVG value={url} size={640} level="M" marginSize={4} bgColor="#ffffff" fgColor="#000000" title={t("qrLabel")} /></div>
          <div className="prayer-share-actions">
            <button className="secondary-button" type="button" onClick={() => { setQr(false); setExpanded(false); }}><ArrowLeft size={17} aria-hidden />{t("back")}</button>
            <button className="secondary-button" type="button" onClick={() => setExpanded(!expanded)}>{expanded ? <Minimize2 size={17} aria-hidden /> : <Maximize2 size={17} aria-hidden />}{t(expanded ? "shrink" : "expand")}</button>
          </div>
        </> : <>
          <div className="prayer-share-options">
            <button className="secondary-button" type="button" disabled={!supported || sharing || copyState === "copying"} onClick={share}><Smartphone size={20} aria-hidden />{t("shareToApp")}</button>
            {value && <button className="secondary-button" type="button" disabled={sharing || copyState === "copying"} onClick={() => copy("text")}><Copy size={20} aria-hidden />{t("shareCopyText")}</button>}
            {buildLink && <button className="secondary-button" type="button" disabled={sharing || copyState === "copying"} onClick={() => copy("link")}><Link2 size={20} aria-hidden />{t("copyLink")}</button>}
            {showQr && buildLink && <button className="secondary-button" type="button" disabled={sharing || copyState === "copying"} onClick={() => { setQr(true); setCopyState("idle"); }}><QrCode size={20} aria-hidden />{t("showQr")}</button>}
          </div>
          <p className="meta">{t(supported ? "shareAppHint" : "shareAppUnavailable")}</p>
          {shareFailed && <p role="alert" className="prayer-message">{t("shareAppFailed")}</p>}
        </>}
        {copyState === "copied" && <p className="meta" role="status">{t(copyKind === "text" ? "shareTextCopied" : "linkCopied")}</p>}
        {copyState === "failed" && <p className="prayer-message" role="alert">{t(copyKind === "text" ? "shareTextFailed" : "copyFailed")}</p>}
        {(qr || copyState === "failed" && copyKind === "link") && <div className="management-form"><label>{t("shareLink")}<input readOnly value={url} onFocus={(event) => event.currentTarget.select()} /></label></div>}
        {copyState === "failed" && copyKind === "text" && <div className="management-form"><label>{t("shareCopyText")}<textarea readOnly rows={6} value={value} onFocus={event => event.currentTarget.select()} /></label></div>}
      </div>
    </dialog>
  </>;
}
