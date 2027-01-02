"use client";

import { newUuid } from "@/lib/browser-compat";
import { useEffect, useMemo, useRef, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { loadBulletinAnnouncements } from "@/app/bulletin/actions";
import { allAnnouncementRows, announcementCalendarRows, type AnnouncementImport } from "@/lib/bulletin-announcements";
import type { AnnouncementDraft } from "@/lib/bulletin-sync-review";
import { BulletinSyncReview } from "./bulletin-sync-review";
import type { GenerationCandidate } from "@/lib/bulletin-generation";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "./language-provider";
import { formatClockTime } from "@/lib/clock-time";
import { AiSkillGuide } from "./ai-skill-guide";
import { AiGenerationProgress } from "./ai-generation-progress";
import { useBulletinProgress } from "./use-bulletin-progress";
import { bulletinProgressSteps } from "@/lib/ai-generation-progress";

type Props = {
  active: boolean;
  ai?: boolean;
  disabled: boolean; date: string; onBusy: (busy: boolean) => void;
  draft?: AnnouncementDraft;
  onApply?: (next: AnnouncementDraft) => void;
};

type Snapshot = Awaited<ReturnType<typeof loadBulletinAnnouncements>>;

export function BulletinAnnouncementSync(props: Props) {
  const [attempt, setAttempt] = useState(0);
  return <ApprovedSource key={props.date + "/" + attempt} {...props} reload={() => setAttempt(old => old + 1)} />;
}

function ApprovedSource({ active, date, reload, ...props }: Props & { reload: () => void }) {
  const { t } = useLanguage();
  const [snapshot, setSnapshot] = useState<Snapshot>();
  const request = useRef<Promise<Snapshot> | null>(null);
  useEffect(() => {
    if (!active || snapshot) return;
    let current = true;
    request.current ??= loadBulletinAnnouncements(date);
    void request.current.then(
      result => { if (current) setSnapshot(result); },
      () => { if (current) setSnapshot({ error: "bulletinSyncFailed" }); },
    );
    return () => { current = false; };
  }, [active, date, snapshot]);

  if (!snapshot) return active ? <p role="status">{t("bulletinSyncLoading")}</p> : null;
  if (snapshot.error) return <div className="bulletin-sync-notice" role="status">
    <p>{date} · {t(snapshot.error)}</p>
    {snapshot.error !== "bulletinAdsSunday" && snapshot.error !== "bulletinAdsForbidden" &&
      <button type="button" className="secondary-button" onClick={reload}><RefreshCw size={16} />{t("bulletinAdsReload")}</button>}
  </div>;
  return <ApprovedNotices {...props} date={date} source={snapshot.data} digest={snapshot.digest} reload={reload} />;
}

function ApprovedNotices({ disabled, date, onBusy, draft, onApply, ai = true, source, digest, reload }:
  Omit<Props, "active"> & { source: AnnouncementImport; digest: string; reload: () => void }) {
  const { t, locale } = useLanguage();
  const [candidate, setCandidate] = useState<GenerationCandidate | null>(null);
  const [message, setMessage] = useState<MessageKey | null>(null);
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);
  const [showOriginal, setShowOriginal] = useState(false);
  const run = useRef<string | null>(null);
  const uncertainRun = useRef<{ id: string; date: string } | null>(null);
  const generation = useBulletinProgress();
  const progress = generation.progress?.context === date ? generation.progress : undefined;
  const rows = useMemo(() => allAnnouncementRows(source), [source]);
  const generated = candidate?.context?.date === date ? candidate : null;
  const { rows: previewRows, dates: previewDates } = useMemo(() => generated && !showOriginal
    ? { rows: generated.rows ?? [], dates: generated.events ?? [] }
    : { rows, dates: announcementCalendarRows(rows) }, [generated, showOriginal, rows]);
  const warnings = [...source.warnings, ...(!showOriginal ? generated?.warnings ?? [] : [])];
  function dismiss() {
    setShowOriginal(false); setCandidate(null); setMessage(null); setReference("");
    generation.reset();
  }
  async function generate() {
    if (!rows.length || busy || run.current) return;
    const id = uncertainRun.current?.date === date ? uncertainRun.current.id : newUuid(); run.current = id;
    setBusy(true); onBusy(true); setMessage(null); setReference("");
    try {
      const result = await generation.prepare({ id, kind: "announcements", date, announcementDigest: digest }, date);
      if (run.current !== id) return;
      uncertainRun.current = result.error === "bulletinAiRunning" ? { id, date } : null;
      if (result.candidate) { setCandidate(result.candidate); setShowOriginal(false); }
      else { setMessage(result.error ?? "sermonGenerateFailed"); setReference(result.requestId ?? id); }
    } catch { if (run.current === id) { uncertainRun.current = { id, date }; setMessage("bulletinAiConnection"); setReference(id); } }
    finally { if (run.current === id) { run.current = null; setBusy(false); onBusy(false); } }
  }
  async function cancelGeneration() {
    const id = run.current;
    if (!id) return;
    run.current = null;
    const cancelled = await generation.cancel(id);
    uncertainRun.current = cancelled ? null : { id, date };
    setBusy(false); onBusy(false); setMessage(cancelled ? "sermonCancelled" : "bulletinAiConnection");
    if (!cancelled) setReference(id);
  }
  const stale = message === "bulletinAdsChanged" || message === "bulletinAdsEmpty";
  return <div className="bulletin-announcement-sync" lang={locale}>
    {ai && !stale && <ol className="bulletin-sync-steps" aria-label={t("bulletinAiSteps")}>
      {["bulletinAiStepSource", "bulletinAiStepPrepare", "bulletinAiStepReview"].map((key, index) => <li key={key} aria-current={index === (generated ? 2 : 1) ? "step" : undefined}><span>{index + 1}</span>{t(key as MessageKey)}</li>)}
    </ol>}
    {!stale && <p className="bulletin-sync-notice" role="status">
      <time dateTime={date}>{date}</time> · <strong>{t("bulletinApprovedCount").replace("{count}", String(rows.length))}</strong>
    </p>}
    {ai && !stale && <AiSkillGuide kind="announcements" />}
    <div className="bulletin-actions">
      {ai && !stale && <button type="button" className="primary-button" disabled={disabled || busy} onClick={() => void generate()}>
        <Sparkles size={16} />{t(busy ? "sermonGenerating" : message && reference ? "bulletinAiRetry" : "bulletinAiPrepare")}
      </button>}
      {!stale && !generated && onApply && <button type="button" className="secondary-button" disabled={disabled || busy}
        aria-expanded={showOriginal} onClick={() => setShowOriginal(!showOriginal)}>{t(showOriginal ? "close" : "bulletinAiShowSource")}</button>}
      {stale && <button type="button" className="secondary-button" onClick={reload}><RefreshCw size={16} />{t("bulletinAdsReload")}</button>}
    </div>
    {progress ? <AiGenerationProgress key={progress.attempt} task="aiProgressAnnouncements" steps={bulletinProgressSteps("announcements")}
      step={progress.step} state={progress.state} message={progress.message ? t(progress.message) : undefined}
      cancel={progress.state === "active" ? () => void cancelGeneration() : undefined} /> : null}
    {message ? <div role="status" className="bulletin-sync-notice"><p>{t(message)}</p>{reference ? <small>{t("bulletinAiReference")}: {reference}</small> : null}</div> : null}
    {!stale && (generated || showOriginal || !onApply) ? <div className="bulletin-sync-preview">
      <div className="bulletin-heading"><strong>{t(generated && !showOriginal ? "sermonReview" : "bulletinSyncAll")} · {previewRows.length}</strong>
        {generated ? <button type="button" className="secondary-button" aria-pressed={showOriginal} onClick={() => setShowOriginal(!showOriginal)}>{t(showOriginal ? "bulletinAiShowResult" : "bulletinAiShowSource")}</button> : null}</div>
      {!showOriginal && generated?.excluded?.length ? <details><summary>{t("bulletinAiExcluded")} · {generated.excluded.length}</summary><ul>{generated.excluded.map((row, index) => <li key={index}><strong>{row.title}</strong><p>{row.body}</p></li>)}</ul></details> : null}
      {warnings.length ? <ul role="alert">{warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul> : null}
      {onApply && draft ? <BulletinSyncReview key={date} date={date} draft={draft} rows={previewRows} dates={previewDates}
        disabled={disabled || busy} cancel={dismiss} onApply={next => {
          onApply(next); dismiss(); setMessage("bulletinSyncDone");
        }} /> : <>
        <ol>{previewRows.map(row => <li key={row.id}><strong>{row.title}</strong><p>{row.body}</p>{row.en?.title ? <strong lang="en">{row.en.title.value}</strong> : null}{row.en?.body ? <p lang="en">{row.en.body.value}</p> : null}{row.url ? <a href={row.url} target="_blank" rel="noopener noreferrer">{t("bulletinSyncLink")}</a> : null}</li>)}</ol>
        <section><h4>{t("bulletinSyncCalendar")} · {previewDates.length}</h4><ul>{previewDates.map(row => <li key={row.id}>{row.schedule?.date} {row.schedule?.allDay ? t("sermonAllDay") : formatClockTime(row.schedule?.time, locale)} {row.title}</li>)}</ul></section>
      </>}
    </div> : null}
  </div>;
}
