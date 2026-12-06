"use client";

import { useState, useTransition } from "react";
import { Check, ExternalLink, RefreshCw, X } from "lucide-react";
import { loadBulletinAnnouncements } from "@/app/bulletin/actions";
import { announcementSourceUrl, allAnnouncementRows, announcementCalendarRows, type AnnouncementImport } from "@/lib/bulletin-announcements";
import { type BulletinRow } from "@/lib/bulletin-content";
import { useLanguage } from "./language-provider";

export function BulletinAnnouncementSync({ disabled, onApply }: { disabled: boolean; onApply: (rows: BulletinRow[], dates: BulletinRow[]) => boolean }) {
  const { t } = useLanguage();
  const [result, setResult] = useState<AnnouncementImport | null>(null);
  const [message, setMessage] = useState("");
  const [pending, startTransition] = useTransition();
  const rows = result ? allAnnouncementRows(result) : [];
  const dates = announcementCalendarRows(rows);
  return <div className="bulletin-announcement-sync">
    <div className="bulletin-actions"><button type="button" className="secondary-button" disabled={disabled || pending} onClick={() => {
      setResult(null); setMessage("");
      startTransition(async () => {
        try {
          const response = await loadBulletinAnnouncements();
          setMessage(response.message);
          if (response.data) setResult(response.data);
        } catch { setMessage(t("bulletinSyncFailed")); }
      });
    }}><RefreshCw size={16} className={pending ? "spin" : undefined} />{t(pending ? "bulletinSyncLoading" : "bulletinSync")}</button>
      <a href={announcementSourceUrl} target="_blank" rel="noopener noreferrer" className="secondary-button"><ExternalLink size={16} />{t("bulletinSyncSource")}</a></div>
    {message ? <p role="status" className="meta">{message}</p> : null}
    {result ? <div className="bulletin-sync-preview">
      <strong>{t("bulletinSyncAll")} · {rows.length}</strong>
      <p className="meta">{t("bulletinSyncReview")}</p>
      <ol>{rows.map(row => <li key={row.id}><strong>{row.title}</strong><p>{row.body}</p>{row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer">{t("bulletinSyncLink")}</a> : null}</li>)}</ol>
      <section><h4>{t("bulletinSyncCalendar")} · {dates.length}</h4><ul>{dates.map(row => <li key={row.id}>{row.title}</li>)}</ul></section>
      {result.warnings.length ? <ul role="alert">{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
      <div className="bulletin-actions"><button type="button" className="secondary-button" disabled={disabled || pending} onClick={() => setResult(null)}><X size={16} />{t("bulletinSyncCancel")}</button>
        <button type="button" className="primary-button" disabled={disabled || pending || !rows.length} onClick={() => {
          if (!confirm(t("bulletinSyncConfirm"))) return;
          if (!onApply(structuredClone(rows), structuredClone(dates))) { setMessage(t("bulletinSyncLimit")); return; }
          setResult(null); setMessage(t("bulletinSyncDone"));
        }}><Check size={16} />{t("bulletinSyncApply")}</button></div>
    </div> : null}
  </div>;
}
