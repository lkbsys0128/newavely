"use client";

import { useRef, useState } from "react";
import { Check, ExternalLink, RefreshCw, Sparkles, X } from "lucide-react";
import { loadBulletinAnnouncements } from "@/app/bulletin/actions";
import { prepareBulletinPart, cancelBulletinPart } from "@/app/sermons/actions";
import { announcementSourceUrl, allAnnouncementRows, announcementCalendarRows, type AnnouncementImport } from "@/lib/bulletin-announcements";
import type { BulletinRow } from "@/lib/bulletin-content";
import type { GenerationCandidate } from "@/lib/bulletin-generation";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "./language-provider";
import { AiSkillGuide } from "./ai-skill-guide";

export function BulletinAnnouncementSync({ disabled, date, onBusy, onApply, ai = true }: {
  ai?: boolean;
  disabled: boolean; date: string; onBusy: (busy: boolean) => void;
  onApply?: (rows: BulletinRow[], dates: BulletinRow[]) => boolean;
}) {
  const { t, locale } = useLanguage();
  const [source, setSource] = useState<AnnouncementImport | null>(null);
  const [candidate, setCandidate] = useState<GenerationCandidate | null>(null);
  const [message, setMessage] = useState<MessageKey | null>(null);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState<"sheet" | "ai" | null>(null);
  const [showOriginal, setShowOriginal] = useState(false);
  const run = useRef<string | null>(null);
  const uncertainRun = useRef<string | null>(null);
  const rows = source ? allAnnouncementRows(source) : [];
  const generated = candidate?.context?.date === date ? candidate : null;
  const previewRows = generated && !showOriginal ? generated.rows ?? [] : rows;
  const previewDates = generated && !showOriginal ? generated.events ?? [] : announcementCalendarRows(rows);
  const warnings = [...(source?.warnings ?? []), ...(!showOriginal ? generated?.warnings ?? [] : [])];
  async function load() {
    setBusy("sheet"); onBusy(true); setMessage(null); setReference("");
    try {
      const result = await loadBulletinAnnouncements();
      if (!result.data) { setMessage("bulletinAiSheetFailed"); return; }
      setSource(result.data); setCandidate(null); setShowOriginal(false);
      uncertainRun.current = null;
    } catch { setMessage("bulletinSyncFailed"); }
    finally { setBusy(null); onBusy(false); }
  }
  async function generate() {
    if (!rows.length || busy) return;
    const id = uncertainRun.current ?? crypto.randomUUID(); run.current = id;
    setBusy("ai"); onBusy(true); setMessage(null); setReference("");
    try {
      const result = await prepareBulletinPart({ id, kind: "announcements", date,
        announcements: rows.map(({ id, title, body, url }) => ({ id, title, body, url })) });
      if (run.current !== id) return;
      uncertainRun.current = result.error === "bulletinAiRunning" ? id : null;
      if (result.candidate) { setCandidate(result.candidate); setShowOriginal(false); }
      else { setMessage(result.error ?? "sermonGenerateFailed"); setReference(result.requestId ?? id); }
    } catch { if (run.current === id) { uncertainRun.current = id; setMessage("bulletinAiConnection"); setReference(id); } }
    finally { if (run.current === id) { run.current = null; setBusy(null); onBusy(false); } }
  }
  return <div className="bulletin-announcement-sync" lang={locale} aria-busy={Boolean(busy)}>
    {ai && <ol className="bulletin-sync-steps" aria-label={t("bulletinAiSteps")}>
      {["bulletinAiStepSource", "bulletinAiStepPrepare", "bulletinAiStepReview"].map((key, index) => <li key={key} aria-current={index === (!source ? 0 : generated ? 2 : 1) ? "step" : undefined}><span>{index + 1}</span>{t(key as MessageKey)}</li>)}
    </ol>}
    <div className="bulletin-actions">
      <button type="button" className="secondary-button" disabled={disabled || Boolean(busy)} onClick={() => void load()}><RefreshCw size={16} className={busy === "sheet" ? "spin" : undefined} />{t(busy === "sheet" ? "bulletinSyncLoading" : "bulletinSync")}</button>
      {ai && source ? <button type="button" className="primary-button" disabled={disabled || Boolean(busy) || !rows.length} onClick={() => void generate()}><Sparkles size={16} />{t(busy === "ai" ? "sermonGenerating" : message ? "bulletinAiRetry" : "bulletinAiPrepare")}</button> : null}
      <a href={announcementSourceUrl} target="_blank" rel="noopener noreferrer" className="secondary-button"><ExternalLink size={16} />{t("bulletinSyncSource")}</a>
    </div>
    {ai && <AiSkillGuide kind="announcements" />}
    {busy === "ai" ? <div role="status"><p>{t("bulletinAiWorking")}</p><button type="button" className="secondary-button" onClick={() => {
      const id = run.current; run.current = null; uncertainRun.current = null; setBusy(null); onBusy(false); setMessage("sermonCancelled");
      if (id) void cancelBulletinPart(id).catch(() => {});
    }}><X size={16} />{t("sermonCancel")}</button></div> : null}
    {message ? <div role="status" className="bulletin-sync-notice"><p>{t(message)}</p>{reference ? <small>{t("bulletinAiReference")}: {reference}</small> : null}</div> : null}
    {source ? <div className="bulletin-sync-preview">
      <div className="bulletin-heading"><strong>{t(generated && !showOriginal ? "sermonReview" : "bulletinSyncAll")} · {previewRows.length}</strong>
        {generated ? <button type="button" className="secondary-button" aria-pressed={showOriginal} onClick={() => setShowOriginal(!showOriginal)}>{t(showOriginal ? "bulletinAiShowResult" : "bulletinAiShowSource")}</button> : null}</div>
      <ol>{previewRows.map(row => <li key={row.id}><strong>{row.title}</strong><p>{row.body}</p>{row.en?.title ? <strong lang="en">{row.en.title.value}</strong> : null}{row.en?.body ? <p lang="en">{row.en.body.value}</p> : null}{row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer">{t("bulletinSyncLink")}</a> : null}</li>)}</ol>
      <section><h4>{t("bulletinSyncCalendar")} · {previewDates.length}</h4><ul>{previewDates.map(row => <li key={row.id}>{row.schedule?.date} {row.schedule?.time} {row.title}</li>)}</ul></section>
      {!showOriginal && generated?.excluded?.length ? <details><summary>{t("bulletinAiExcluded")} · {generated.excluded.length}</summary><ul>{generated.excluded.map((row, index) => <li key={index}><strong>{row.title}</strong><p>{row.body}</p></li>)}</ul></details> : null}
      {warnings.length ? <ul role="alert">{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
      <div className="bulletin-actions"><button type="button" className="secondary-button" disabled={disabled || Boolean(busy)} onClick={() => { setSource(null); setCandidate(null); setMessage(null); setReference(""); }}><X size={16} />{t("bulletinSyncCancel")}</button>
        {onApply && <button type="button" className="primary-button" disabled={disabled || Boolean(busy) || !previewRows.length} onClick={() => {
          if (!confirm(t("bulletinSyncConfirm"))) return;
          if (!onApply(structuredClone(previewRows), structuredClone(previewDates))) { setMessage("bulletinSyncLimit"); return; }
          setSource(null); setCandidate(null); setReference(""); setMessage("bulletinSyncDone");
        }}><Check size={16} />{t(generated && !showOriginal ? "sermonApplyResult" : "bulletinAiApplySource")}</button>}</div>
    </div> : null}
  </div>;
}
