"use client";

import { useMemo, useRef, useState } from "react";
import { ExternalLink, RefreshCw, Sparkles, X } from "lucide-react";
import { loadBulletinAnnouncements } from "@/app/bulletin/actions";
import { prepareBulletinPart, cancelBulletinPart } from "@/app/sermons/actions";
import { announcementSourceUrl, allAnnouncementRows, announcementCalendarRows, type AnnouncementImport } from "@/lib/bulletin-announcements";
import type { AnnouncementDraft } from "@/lib/bulletin-sync-review";
import { BulletinSyncReview } from "./bulletin-sync-review";
import type { GenerationCandidate } from "@/lib/bulletin-generation";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "./language-provider";
import { AiSkillGuide } from "./ai-skill-guide";

export function BulletinAnnouncementSync({ disabled, date, onBusy, draft, onApply, ai = true }: {
  ai?: boolean;
  disabled: boolean; date: string; onBusy: (busy: boolean) => void;
  draft?: AnnouncementDraft;
  onApply?: (next: AnnouncementDraft) => void;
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
  const rows = useMemo(() => source ? allAnnouncementRows(source) : [], [source]);
  const generated = candidate?.context?.date === date ? candidate : null;
  const { rows: previewRows, dates: previewDates } = useMemo(() => generated && !showOriginal
    ? { rows: generated.rows ?? [], dates: generated.events ?? [] }
    : { rows, dates: announcementCalendarRows(rows) }, [generated, showOriginal, rows]);
  const warnings = [...(source?.warnings ?? []), ...(!showOriginal ? generated?.warnings ?? [] : [])];
  function dismiss() {
    setSource(null); setCandidate(null); setMessage(null); setReference("");
  }
  async function load() {
    dismiss();
    setBusy("sheet"); onBusy(true);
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
      {!showOriginal && generated?.excluded?.length ? <details><summary>{t("bulletinAiExcluded")} · {generated.excluded.length}</summary><ul>{generated.excluded.map((row, index) => <li key={index}><strong>{row.title}</strong><p>{row.body}</p></li>)}</ul></details> : null}
      {warnings.length ? <ul role="alert">{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
      {onApply && draft ? <BulletinSyncReview key={date} date={date} draft={draft} rows={previewRows} dates={previewDates}
        disabled={disabled || Boolean(busy)} cancel={dismiss} onApply={next => {
          onApply(next); dismiss(); setMessage("bulletinSyncDone");
        }} /> : <>
        <ol>{previewRows.map(row => <li key={row.id}><strong>{row.title}</strong><p>{row.body}</p>{row.en?.title ? <strong lang="en">{row.en.title.value}</strong> : null}{row.en?.body ? <p lang="en">{row.en.body.value}</p> : null}{row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer">{t("bulletinSyncLink")}</a> : null}</li>)}</ol>
        <section><h4>{t("bulletinSyncCalendar")} · {previewDates.length}</h4><ul>{previewDates.map(row => <li key={row.id}>{row.schedule?.date} {row.schedule?.time} {row.title}</li>)}</ul></section>
        <button type="button" className="secondary-button" disabled={disabled || Boolean(busy)} onClick={dismiss}><X size={16} />{t("bulletinSyncCancel")}</button>
      </>}
    </div> : null}
  </div>;
}
