"use client";

import { createPortal } from "react-dom";
import { useCallback, useId, useRef, useState } from "react";
import { Share2, Copy, QrCode, X, ArrowLeft, Maximize2, Minimize2, Smartphone, Link2, Check } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import { prayerShareLink } from "@/lib/prayer-share-link";
import { IconAction } from "@/components/action-tools";
import { useLanguage } from "@/components/language-provider";
import { nativeShareAvailable, shareWithDevice } from "@/lib/share-actions";

export function PrayerShare({ text }: { text?: string } = {}) {
  const { t } = useLanguage();
  return <PageShare description={t("prayerPermanentShare")} title={t("prayer")} text={text} buildLink={() => prayerShareLink} showQr />;
}

export function BulletinShare({ text, getText }: { text?: string; getText?: () => string } = {}) {
  const { t } = useLanguage();
  return <PageShare description={t("bulletinPermanentQr")} title={t("bulletin")} text={text} getText={getText} buildLink={(origin) => new URL("/bulletin", origin).href} showQr />;
}

// Explicitly supplied content and links only: never scrape the DOM or use the current URL.
export function PageShare({ title, description, buildLink, text, getText, showQr = false, label, className = "", disabled = false }: {
  title: string; description?: string; buildLink?: (origin: string) => string; text?: string; getText?: () => string;
  showQr?: boolean; label?: string; className?: string; disabled?: boolean;
}) {
  const { t } = useLanguage();
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const busy = useRef(false);
  // Mount only the active sheet, outside page-specific toolbars and list item styles.
  const [link, setLink] = useState<string | null>(null);
  const [openedText, setOpenedText] = useState("");
  const url = link ?? "";
  const mountDialog = useCallback((node: HTMLDialogElement | null) => {
    dialog.current = node;
    if (node && !node.open) node.showModal();
  }, []);
  const [qr, setQr] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [supported, setSupported] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copying" | "copied" | "failed">("idle");
  const [copyKind, setCopyKind] = useState<"link" | "text">("link");
  const [sharing, setSharing] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const value = getText ? openedText : text?.trim() || "";
  const triggerLabel = label || t("share");
  const shareData = (link: string, body = value): ShareData => ({ title, ...(body ? { text: body } : {}), ...(link ? { url: link } : {}) });
  function open() {
    const link = buildLink?.(window.location.origin) || "";
    const body = getText ? getText().trim() : value;
    if (getText) setOpenedText(body);
    setLink(link);
    setSupported(nativeShareAvailable(navigator, shareData(link, body)));
    setQr(false); setExpanded(false); setCopyState("idle"); setShareFailed(false);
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
  function copyButton(kind: "link" | "text") {
    const copied = copyState === "copied" && copyKind === kind;
    const Icon = copied ? Check : kind === "link" ? Link2 : Copy;
    return <button type="button" disabled={sharing || copyState === "copying"} onClick={() => copy(kind)}>
      <Icon size={20} aria-hidden />
      <span aria-live="polite">{copied ? t(kind === "link" ? "linkCopied" : "shareTextCopied") : t(kind === "link" ? "copyLink" : "shareCopyText")}</span>
    </button>;
  }
  if (!buildLink && !getText && !value) return null;
  return <>
    <IconAction className={`page-share-trigger ${className}`} label={`${triggerLabel} · ${title}`}
      disabled={disabled} onClick={open} aria-haspopup="dialog">
      <Share2 size={20} aria-hidden="true" />
    </IconAction>
    {link !== null && createPortal(<dialog ref={mountDialog} className={`prayer-share-dialog${expanded ? " is-expanded" : ""}`}
      aria-labelledby={id} onClose={() => setLink(null)}
      onCancel={event => { if (busy.current) event.preventDefault(); }}
      onClick={(event) => { if (!busy.current && event.target === event.currentTarget) dialog.current?.close(); }}>
      <div className="prayer-share-content">
        <header className="prayer-share-header">
          <h2 id={id}><span>{qr ? t("qrLabel") : triggerLabel}</span>{title}</h2>
          <button className="prayer-icon-button" type="button" aria-label={t("close")} title={t("close")} disabled={sharing || copyState === "copying"} onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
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
            {supported && <button type="button" disabled={sharing || copyState === "copying"} onClick={share}>
              <Smartphone size={20} aria-hidden />{t("shareToApp")}
            </button>}
            {buildLink && copyButton("link")}
            {value && copyButton("text")}
            {showQr && buildLink && <button type="button" disabled={sharing || copyState === "copying"} onClick={() => { setQr(true); setCopyState("idle"); }}>
              <QrCode size={20} aria-hidden />{t("showQr")}
            </button>}
          </div>
          {shareFailed && <p role="alert" className="prayer-message">{t("shareAppFailed")}</p>}
        </>}
        {copyState === "failed" && <p className="prayer-message" role="alert">{t(copyKind === "text" ? "shareTextFailed" : "copyFailed")}</p>}
        {url && <div className="management-form"><label>{t("shareLink")}<textarea readOnly value={url} rows={2} dir="ltr" spellCheck={false} onFocus={(event) => event.currentTarget.select()} onClick={(event) => {
          const field = event.currentTarget;
          field.focus({ preventScroll: true });
          // WebKit can collapse the selection while finishing a native tap.
          requestAnimationFrame(() => { if (document.activeElement === field) field.select(); });
        }} /></label></div>}
        {copyState === "failed" && copyKind === "text" && <div className="management-form"><label>{t("shareCopyText")}<textarea readOnly rows={6} value={value} onFocus={event => event.currentTarget.select()} /></label></div>}
      </div>
    </dialog>, document.body)}
  </>;
}
