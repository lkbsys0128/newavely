"use client";

import { newUuid } from "@/lib/browser-compat";
import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { ChevronRight, Music2, Pencil, Plus, Trash2, RefreshCw, X } from "lucide-react";
import { cancelPrayerGeneration, getPrayerGenerationJob, listOwnPrayerGenerationJobs, startPrayerGeneration } from "@/app/prayer/generation-actions";
import { maxPrayerSongs, prayerGenerationInputSchema, type GenerationJob, type PrayerReplacement } from "@/lib/prayer-generation";
import { archiveDraft, selectedSongs, type ArchivedSong } from "@/lib/prayer-song-archive";
import { ArchiveButton } from "./prayer-song-archive";
import { EditOptions } from "./action-tools";
import { useLanguage } from "./language-provider";
import { startVisiblePolling } from "@/lib/visible-polling";
import { AiSkillGuide } from "./ai-skill-guide";
import { AiGenerationProgress } from "./ai-generation-progress";
import { prayerProgressStageIndex, prayerProgressSteps, prayerRegenerationProgressSteps, type AiProgressState } from "@/lib/ai-generation-progress";
import { prayerDraftIssueText } from "@/lib/prayer-resource-issues";

type Draft = { eventDate: string; beforeSongs: string[]; afterSongs: string[]; replacement?: PrayerReplacement; savedDraft?: GenerationJob["draft"]; fromArchive?: boolean };
type Submission = Draft & { requestId: string; reuse?: GenerationJob["reuse"] };
type Notice = { message: string; error?: boolean };
const serverActions = { cancelPrayerGeneration, getPrayerGenerationJob, listOwnPrayerGenerationJobs, startPrayerGeneration };
type Regeneration = { target: PrayerReplacement; beforeSongs: string[]; afterSongs: string[] };
type Props = { today: string; generationEnabled: boolean; open: boolean; onClose?: () => void; onEditDraft?: (draft: Draft) => void;
  regeneration?: Regeneration; actions?: typeof serverActions };

const statusLabels: Record<GenerationJob["status"], import("@/lib/i18n").MessageKey> = {
  queued: "uiQueued", running: "uiCheckingSources", needs_input: "uiNeedsReview", completed: "uiSaved", failed: "uiGenerationFailed", cancelled: "uiJobCanceled",
};
const activeJob = (job: GenerationJob | null) => job?.status === "queued" || job?.status === "running";
const emptyDraft = (today: string, regeneration?: Regeneration): Draft => ({
  eventDate: today, beforeSongs: regeneration?.beforeSongs ?? ["", ""], afterSongs: regeneration?.afterSongs ?? ["", ""],
});
const jobDraft = (job: GenerationJob): Draft => ({ eventDate: job.eventDate,
  beforeSongs: [...job.beforeSongs], afterSongs: [...job.afterSongs], ...(job.replacement ? { replacement: job.replacement } : {}) });

function jobProgressStage(job: GenerationJob | null | undefined) {
  return job?.progressStage ?? (job?.status === "running" ? "research" : job?.status === "queued" ? "queue" : undefined);
}

function newestJob(previous: GenerationJob | undefined, next: GenerationJob) {
  if (previous && (Date.parse(previous.updatedAt) > Date.parse(next.updatedAt) || (!activeJob(previous) && activeJob(next)))) return previous;
  const reached = jobProgressStage(previous);
  const incoming = jobProgressStage(next);
  if (reached && (!incoming || prayerProgressStageIndex[reached] > prayerProgressStageIndex[incoming])) {
    return { ...next, progressStage: reached };
  }
  return next;
}

export function PrayerGenerationPanel({ today, generationEnabled, open, onClose, onEditDraft, regeneration, actions = serverActions }: Props) {
  const { t, locale } = useLanguage();
  const loadFailedText = t("uiLoadFailed");
  const pausedText = t("uiPaused");
  const checkFailedText = t("uiCheckFailed");
  const connectionFailedText = t("uiConnectionFailed");

  const targetId = regeneration?.target.id;
  const targetVersion = regeneration?.target.version;
  const [draft, setDraft] = useState<Draft>(() => emptyDraft(today, regeneration));
  const [picks, setPicks] = useState<Record<"beforeSongs" | "afterSongs", (ArchivedSong | undefined)[]>>({ beforeSongs: [], afterSongs: [] });
  const reuse = selectedSongs(draft, picks);
  const reusedCount = Object.keys(reuse).length;
  const hasPicks = reusedCount > 0;
  const searchCount = [...draft.beforeSongs, ...draft.afterSongs].filter(title => title.trim()).length - reusedCount;
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [job, setJob] = useState<GenerationJob | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [pollNotice, setPollNotice] = useState("");
  const [loading, setLoading] = useState(open && generationEnabled);
  const [pending, setPending] = useState(false);
  const [uncertain, setUncertain] = useState(false);
  const [pollEpoch, setPollEpoch] = useState(0);
  const [progressRequest, setProgressRequest] = useState<string | null>(null);
  const selectedId = useRef<string | null>(null);
  const submission = useRef<Submission | null>(null);
  const mutationPending = useRef(false);
  const listPending = useRef(false);
  const draftTouched = useRef(false);
  const mounted = useRef(true);
  const heading = useRef<HTMLHeadingElement>(null);
  const requestTail = useRef<Promise<unknown>>(Promise.resolve());
  const busy = pending || loading;
  const saved = job?.status === "completed" && Boolean(job.meetingId);
  const readyToReview = Boolean(job?.replacement && job.draft && !job.draft.issues.length);
  function statusText(item: GenerationJob) {
    if (!item.replacement) return t(statusLabels[item.status]);
    if (item.draft && !item.draft.issues.length) return t("prayerRegenerateReady");
    return t(item.status === "failed" ? "prayerGenerationStatusFailed" : item.status === "cancelled" ? "prayerGenerationStatusCancelled"
      : item.status === "queued" ? "aiProgressQueue" : item.status === "running" ? "aiProgressResearch" : "aiProgressNeedsInput");
  }
  const fieldsDisabled = busy || !generationEnabled || Boolean(job) || uncertain;
  const shown = job ? jobDraft(job) : draft;
  const selectedJobId = job?.id;
  const selectedJobStatus = job?.status;
  const progressState: AiProgressState = saved || readyToReview ? "complete" : job?.status === "completed" ? "uncertain"
    : job?.status === "needs_input" ? "needsInput" : job?.status === "failed" ? "failed" : job?.status === "cancelled" ? "cancelled"
    : uncertain && !pending ? "uncertain" : !job && notice?.error && !pending ? "failed" : "active";
  const progressStage = jobProgressStage(job);
  const progressStep = progressStage ? prayerProgressStageIndex[progressStage] : !job ? 0 : undefined;

  // All action calls are serialized, including polling and manual refreshes.
  const request = useCallback(function runRequest<T>(work: () => Promise<T>): Promise<T> {
    const next = requestTail.current.then(work, work);
    requestTail.current = next.catch(() => undefined);
    return next;
  }, []);

  const acceptJob = useCallback((next: GenerationJob, select = false) => {
    if (!mounted.current) return;
    setJobs((current) => [...current.filter((item) => item.id !== next.id), newestJob(current.find((item) => item.id === next.id), next)]
      .sort((a, b) => Number(activeJob(b)) - Number(activeJob(a)) || b.createdAt.localeCompare(a.createdAt)).slice(0, 5));
    if (select || selectedId.current === next.id) {
      selectedId.current = next.id;
      setJob((current) => newestJob(current?.id === next.id ? current : undefined, next));
      if (!activeJob(next)) setPollNotice("");
    }
  }, []);

  const refreshJobs = useCallback(async () => {
    if (mutationPending.current || listPending.current) return;
    listPending.current = true;
    try {
      const result = await request(async () => {
        if (!mounted.current) return undefined;
        setLoading(true);
        return actions.listOwnPrayerGenerationJobs();
      });
      if (!mounted.current || !result) return;
      if (!result.ok) { setNotice({ message: result.message, error: true }); return; }
      const fetched = (result.jobs ?? []).filter((item) => item.replacement?.id === targetId);
      setJobs(fetched);
      const selected = fetched.find((item) => item.id === (submission.current?.requestId ?? selectedId.current));
      const latestDraft = targetVersion === undefined ? undefined
        : fetched.find((item) => item.replacement?.version === targetVersion && item.draft);
      const resume = selected ?? (!selectedId.current && !draftTouched.current ? fetched.find(activeJob) ?? latestDraft : undefined);
      if (resume) {
        acceptJob(resume, true);
        if (submission.current?.requestId === resume.id) { submission.current = null; setUncertain(false); }
      }
    } catch {
      if (mounted.current) setNotice({ message: loadFailedText, error: true });
    } finally { listPending.current = false; if (mounted.current) setLoading(false); }
  }, [acceptJob, request, actions, targetId, targetVersion, loadFailedText]);

  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);

  useEffect(() => {
    if (!open) return;
    heading.current?.focus();
    if (generationEnabled) void refreshJobs();
  }, [open, generationEnabled, refreshJobs]);

  useEffect(() => {
    if (!open || !generationEnabled || !selectedJobId || !["queued", "running"].includes(selectedJobStatus ?? "")) return;
    const id = selectedJobId;
    let cancelled = false;
    let failures = 0;
    const deadline = Date.now() + 20 * 60_000;
    async function poll(): Promise<number | null> {
      if (cancelled) return null;
      if (Date.now() >= deadline || failures >= 5) {
        setPollNotice(pausedText);
        return null;
      }
      if (mutationPending.current) return 15_000;
      let stillRunning = true;
      try {
        const result = await request(async () => cancelled || document.visibilityState === "hidden" || mutationPending.current
          ? undefined : actions.getPrayerGenerationJob(id));
        if (cancelled || selectedId.current !== id) return null;
        if (!result) return 8_000;
        if (result.ok && result.job) {
          failures = 0;
          acceptJob(result.job);
          setPollNotice("");
          stillRunning = activeJob(result.job);
        } else {
          failures += 1;
          setPollNotice(result.message || checkFailedText);
        }
      } catch {
        if (cancelled) return null;
        failures += 1;
        setPollNotice(connectionFailedText);
      }
      return !cancelled && stillRunning ? (failures ? Math.min(30_000, 5_000 * 2 ** failures) : 8_000) : null;
    }
    const stopPolling = startVisiblePolling(poll, pollEpoch ? 0 : 5_000);
    return () => { cancelled = true; stopPolling(); };
  }, [open, generationEnabled, selectedJobId, selectedJobStatus, pollEpoch, acceptJob, request, actions, pausedText, checkFailedText, connectionFailedText]);

  async function generate(retryJob?: GenerationJob) {
    if (!generationEnabled || mutationPending.current || loading) return;
    const attempt = retryJob ? { requestId: retryJob.id, ...jobDraft(retryJob), reuse: retryJob.reuse } : submission.current ?? {
      requestId: newUuid(), eventDate: draft.eventDate,
      ...(hasPicks ? { reuse } : {}),
      beforeSongs: draft.beforeSongs.map((song) => song.trim()),
      afterSongs: draft.afterSongs.map((song) => song.trim()),
      ...(regeneration ? { replacement: regeneration.target } : {}),
    };
    submission.current = attempt;
    mutationPending.current = true;
    setProgressRequest(attempt.requestId);
    setPending(true); setNotice(null);
    try {
      const result = await request(() => actions.startPrayerGeneration(attempt));
      if (!mounted.current) return;
      if (result.job) {
        setProgressRequest(result.job.id);
        acceptJob(result.job, true); submission.current = null; setUncertain(false);
      } else if (result.uncertain || result.ok) {
        setUncertain(true);
      } else {
        submission.current = null; setUncertain(false);
      }
      setNotice(result.job?.message === result.message ? null : { message: result.message, error: !result.ok });
    } catch {
      if (mounted.current) {
        setUncertain(true);
        setNotice({ message: t("uiNotConfirmed"), error: true });
      }
    } finally { mutationPending.current = false; if (mounted.current) setPending(false); }
  }

  async function cancelJob() {
    if (!job || !activeJob(job) || mutationPending.current) return;
    mutationPending.current = true; setPending(true); setNotice(null);
    try {
      const result = await request(() => actions.cancelPrayerGeneration(job.id));
      if (!mounted.current) return;
      if (result.job) { acceptJob(result.job, true); submission.current = null; setUncertain(false); }
      setNotice(result.job?.message === result.message ? null : { message: result.message, error: !result.ok });
    } catch {
      if (mounted.current) setNotice({ message: t("uiCancelFailed"), error: true });
    } finally { mutationPending.current = false; if (mounted.current) setPending(false); }
  }

  function newRequest(copy?: GenerationJob) {
    setPicks(copy ? {
      beforeSongs: copy.beforeSongs.map((_, i) => copy.reuse?.[i]),
      afterSongs: copy.afterSongs.map((_, i) => copy.reuse?.[copy.beforeSongs.length + i]),
    } : { beforeSongs: [], afterSongs: [] });
    selectedId.current = null; submission.current = null;
    setJob(null); setDraft(copy ? jobDraft(copy) : emptyDraft(today, regeneration));
    setProgressRequest(null);
    draftTouched.current = Boolean(copy || regeneration);
    setUncertain(false); setNotice(null); setPollNotice("");
  }

  function setSong(group: keyof typeof picks, index: number, value: string, pick?: ArchivedSong) {
    draftTouched.current = true; submission.current = null;
    setDraft(current => ({ ...current, [group]: current[group].map((song, i) => i === index ? value : song) }));
    setPicks(current => ({ ...current, [group]: draft[group].map((_, i) => i === index ? pick : current[group][i]) }));
  }

  function openArchiveDraft() {
    const selected = [...draft.beforeSongs.map((_, i) => picks.beforeSongs[i]), ...draft.afterSongs.map((_, i) => picks.afterSongs[i])];
    const parsed = prayerGenerationInputSchema.safeParse({ eventDate: draft.eventDate,
      beforeSongs: draft.beforeSongs.filter(song => song.trim()), afterSongs: draft.afterSongs.filter(song => song.trim()) });
    if (!parsed.success) { setNotice({ error: true, message: t("songArchiveInvalid") }); return; }
    const titles = [...draft.beforeSongs, ...draft.afterSongs];
    onEditDraft?.({ ...parsed.data, replacement: regeneration?.target, fromArchive: true,
      savedDraft: archiveDraft(parsed.data, selected.filter((_, i) => titles[i].trim())) });
  }

  function recoverDraft(job: GenerationJob) {
    if (!onEditDraft) return;
    if (job.draft || !job.reuse) return onEditDraft({ ...jobDraft(job), savedDraft: job.draft });
    const { eventDate, beforeSongs, afterSongs, reuse } = job;
    const choices = [...beforeSongs, ...afterSongs].map((_, i) => reuse[i]);
    onEditDraft({ ...jobDraft(job), savedDraft: archiveDraft({ eventDate, beforeSongs, afterSongs }, choices) });
  }

  return <section lang={regeneration ? locale : undefined} className="prayer-generation-panel" id="prayer-generation-panel" hidden={!open} aria-labelledby="prayer-generation-title">
    <div className="prayer-generation-heading">
      <div><h2 id="prayer-generation-title" ref={heading} tabIndex={-1}>{job ? <time dateTime={job.eventDate}>{job.eventDate}</time> : regeneration ? t("prayerRegenerateSongs") : t("songArchiveSelect")}</h2>
        </div>
      {onClose ? <button type="button" className="prayer-icon-button" aria-label={t("uiCloseAI")} onClick={onClose}><X size={18} /></button> : null}
    </div>
    <AiSkillGuide kind="prayer" />
    {open && (job || progressRequest) ? (
      <AiGenerationProgress key={job?.id ?? progressRequest} autoOpen={Boolean(progressRequest && (!job || job.id === progressRequest))}
        task="aiProgressPrayerTask" steps={regeneration ? prayerRegenerationProgressSteps : prayerProgressSteps} step={progressStep} state={progressState}
        message={pollNotice || notice?.message || (readyToReview ? t("prayerRegenerateDraftNotice") : !activeJob(job) ? job?.message : undefined)}
        cancel={activeJob(job) ? () => void cancelJob() : undefined} cancelLabel="aiProgressCancelPrayer" cancelDisabled={busy}
        retry={busy || !generationEnabled ? undefined : activeJob(job) && job && (pollNotice || notice?.error) ? () => {
          setPollEpoch((current) => current + 1); void generate(job);
        } : !job && uncertain ? () => void generate() : undefined} />
    ) : null}
    {!generationEnabled ? <p className="prayer-generation-notice" role="status">{t("uiNotReady")}</p> : null}
    {!job ? <form className="management-form prayer-generation-form" onSubmit={(event) => {
      event.preventDefault(); if (!job && !uncertain) void generate();
    }}>
      <p className="meta prayer-generation-hint">{t(regeneration ? "prayerRegenerateHint" : "prayerResearchVersionHint")}</p>
      <div className="prayer-generation-date"><label>{regeneration ? t("prayerRegenerateDate") : t("songArchiveDate")}<input type="date" required value={shown.eventDate} readOnly={Boolean(regeneration)} disabled={fieldsDisabled} onChange={(event) => {
        draftTouched.current = true; submission.current = null; setDraft((current) => ({ ...current, eventDate: event.target.value }));
      }} /></label></div>
      <div className="prayer-generation-song-groups">{(["beforeSongs", "afterSongs"] as const).map((group) => <fieldset key={group} disabled={fieldsDisabled}>
        <legend>{t(group === "beforeSongs" ? "prayerGenerationBefore" : "prayerGenerationAfter")}</legend>
        {shown[group].map((_, index) => <div className="prayer-generation-song-row" key={index}><label>{t("prayerGenerationSong").replace("{count}", String(index + 1))}<input required maxLength={120} value={shown[group][index]}
          placeholder={group === "beforeSongs" ? (index === 0 ? t("uiFirstSong") : t("uiSecondSong")) : (index === 0 ? t("uiThirdSong") : t("uiFourthSong"))}
          onChange={event => setSong(group, index, event.target.value)} /></label>
          <ArchiveButton ai disabled={fieldsDisabled} label={t(group === "beforeSongs" ? "prayerGenerationBefore" : "prayerGenerationAfter") + " " + (index + 1)}
            choose={song => setSong(group, index, song.entry.detail, song)} />
          <button type="button" className="prayer-icon-button" title={t("prayerGenerationRemoveSong").replace("{count}", String(index + 1))} aria-label={t("prayerGenerationRemoveSong").replace("{count}", String(index + 1))} disabled={fieldsDisabled || shown.beforeSongs.length + shown.afterSongs.length <= 1} onClick={() => {
            draftTouched.current = true; submission.current = null;
            setPicks(current => ({ ...current, [group]: current[group].filter((_, i) => i !== index) }));
            setDraft((current) => ({ ...current, [group]: current[group].filter((_, i) => i !== index) }));
          }}><Trash2 size={16} /></button>
          {picks[group][index] && <small className="meta">{t("songArchive")} · {picks[group][index]?.date}</small>}</div>)}
        <button type="button" className="secondary-button" disabled={fieldsDisabled || shown.beforeSongs.length + shown.afterSongs.length >= maxPrayerSongs} onClick={() => {
          draftTouched.current = true; submission.current = null;
          setDraft((current) => ({ ...current, [group]: [...current[group], ""] }));
        }}><Plus size={16} />{t("prayerGenerationAddSong")}</button>
      </fieldset>)}</div>
      {hasPicks && onEditDraft && !uncertain && <div className="prayer-archive-actions" lang={locale}>
        <button type="button" className="secondary-button" disabled={fieldsDisabled} onClick={openArchiveDraft}>
          <Pencil size={16} />{t("songArchiveDraft")}</button>
        <strong aria-live="polite">{t(searchCount ? "songArchiveHybrid" : "songArchiveDevotional")
          .replace("{reuse}", String(reusedCount)).replace("{new}", String(searchCount))}</strong>
        <small className="meta">{t("songArchiveHint")}</small>
      </div>}
      {!job ? <div className="prayer-generation-actions">
        {uncertain ? <button className="primary-button" type="button" disabled={busy || !generationEnabled} onClick={() => void generate()}><RefreshCw size={16} />{pending ? t("uiChecking") : t("uiRetry")}</button>
          : <button className="primary-button" type="submit" disabled={busy || !generationEnabled}><Music2 size={16} />{regeneration ? t(pending ? "prayerRegeneratePending" : "prayerRegenerateSubmit") : t(pending ? "songArchivePending" : "songArchiveGenerate")}</button>}
        {loading ? <span className="meta" role="status">{t("prayerGenerationLoading")}</span> : null}
      </div> : null}
    </form> : null}
    {notice?.message && (notice.error || !job || activeJob(job)) ? <p className={`prayer-generation-notice${notice.error ? " is-error" : ""}`} role={notice.error ? "alert" : "status"}>{notice.message}</p> : null}
    {job ? <div className="prayer-generation-result">
      {!activeJob(job) && <div className="prayer-generation-status" role="status" aria-live="polite" aria-atomic="true">
        <span className={`prayer-generation-badge${job.status === "failed" || job.status === "needs_input" ? " needs-attention" : ""}`}>
          {job.status === "completed" && !saved ? t("uiVerifySave") : statusText(job)}</span>
        <p>{readyToReview ? t("prayerRegenerateDraftNotice") : job.message}</p>
        {["failed", "needs_input"].includes(job.status) ? <p style={{ overflowWrap: "anywhere" }}>{t("prayerGenerationRequestId")} {job.id}</p> : null}
      </div>}
      {pollNotice ? <p className="meta" role="status">{pollNotice}</p> : null}
      {job.draft ? <div className="prayer-generation-summary"><ul>{job.draft.entries.map((entry, index) => {
        if (!["찬양", "묵상/나눔"].includes(entry.title)) return null;
        const missing = job.draft!.issues.filter((issue) => issue.entryIndex === index);
        return <li key={index}><span>{entry.detail || entry.title}</span><span className="meta">{missing.length ? missing.map((issue) => prayerDraftIssueText(issue.message, t)).join(" · ") : t("prayerResearchVerified")}</span></li>;
      })}</ul></div> : null}
      {saved && job.meetingId ? <div className="prayer-generation-actions"><EditOptions label={t("editOrder")}><Link href={`/prayer?id=${encodeURIComponent(job.meetingId)}&edit=1`}><Pencil size={17} />{t("editContent")}</Link>{generationEnabled ? <Link href={`/prayer?id=${encodeURIComponent(job.meetingId)}&regenerate=1`}><RefreshCw size={17} />{t("prayerRegenerate")}</Link> : null}</EditOptions><Link className="secondary-button prayer-generation-open" href={`/prayer?id=${encodeURIComponent(job.meetingId)}`}>{t("uiViewPrayer")}<ChevronRight size={16} /></Link></div> : null}
      {saved && job.resultSummary ? <div className="prayer-generation-summary">
        {job.resultSummary.songs?.length ? <ul>{job.resultSummary.songs.map((song, index) => <li key={index}><span>{song.title}</span><span className="meta">{song.artist}</span></li>)}</ul> : null}
        {job.resultSummary.passage ? <p>{job.resultSummary.passage}{job.resultSummary.devotionalTitle ? ` · ${job.resultSummary.devotionalTitle}` : ""}</p> : null}
        {job.resultSummary.notes?.length ? <ul className="prayer-generation-notes">{job.resultSummary.notes.map((note, index) => <li key={index}>{note}</li>)}</ul> : null}
      </div> : null}
      <div className="prayer-generation-actions">
        {activeJob(job) ? <>
          {pollNotice || notice?.error ? <button className="secondary-button" type="button" disabled={busy || !generationEnabled} onClick={() => { setPollEpoch((current) => current + 1); void generate(job); }}><RefreshCw size={16} />{t("uiCheckAgain")}</button> : null}
          <button className="secondary-button" type="button" disabled={busy} onClick={() => void cancelJob()}><X size={16} />{t("uiCancelAI")}</button>
        </> : <>
          {onEditDraft && ["needs_input", "failed"].includes(job.status) ? <button className="primary-button" type="button" disabled={busy} onClick={() => recoverDraft(job)}><Pencil size={16} />{job.replacement ? t("prayerRegenerateReview") : t("uiManualReview")}</button> : null}
          {!saved ? <button className="secondary-button" type="button" disabled={busy || !generationEnabled} onClick={() => newRequest(job)}>{t("prayerGenerationRetryInput")}</button> : null}
          <button className="secondary-button" type="button" disabled={busy || !generationEnabled} onClick={() => newRequest()}>{t("prayerGenerationNewRequest")}</button>
        </>}
      </div>
    </div> : null}
    {generationEnabled && !activeJob(job) ? <details className="prayer-generation-history" onToggle={(event) => { if (event.currentTarget.open && !busy) void refreshJobs(); }}><summary>{t("prayerGenerationPrevious")} {jobs.length ? `(${jobs.length})` : ""}</summary>
      {jobs.length ? <ul>{jobs.map((item) => <li key={item.id}><button type="button" aria-pressed={job?.id === item.id} disabled={busy || uncertain} onClick={() => {
        acceptJob(item, true); setNotice(null); setPollNotice("");
      }}><span><time dateTime={item.eventDate}>{item.eventDate}</time><span className="meta">{[...item.beforeSongs, ...item.afterSongs][0]} · {item.beforeSongs.length + item.afterSongs.length}{t("uiSongs")}</span></span>
        <span>{item.status === "completed" && !item.meetingId ? t("uiCheckResult") : statusText(item)}</span></button></li>)}</ul>
        : <p className="meta">{t(loading ? "prayerGenerationLoading" : "prayerGenerationEmpty")}</p>}
    </details> : null}
  </section>;
}
