"use client";

import { ListEmptyState } from "@/components/list-empty-state";
import { newUuid, cloneBulletinData } from "@/lib/browser-compat";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RefreshCw, Sparkles } from "lucide-react";
import { useLanguage } from "./language-provider";
import { formatClockTime } from "@/lib/clock-time";
import { AiSkillGuide } from "./ai-skill-guide";
import { getSermon, listSermons, getPreparedBulletinParts, type SermonSummary } from "@/app/sermons/actions";
import { applySermon, type Sermon } from "@/lib/sermons";
import { discussionRows, mergeDiscussion } from "@/lib/sermon-pdf";
import { isScriptureRow, type BulletinContent } from "@/lib/bulletin-content";
import type { GenerationCandidate, GenerationKind } from "@/lib/bulletin-generation";
import type { MessageKey } from "@/lib/i18n";
import styles from "./sermon-workflow.module.css";
import { AiGenerationProgress } from "./ai-generation-progress";
import { useBulletinProgress } from "./use-bulletin-progress";
import { bulletinProgressSteps } from "@/lib/ai-generation-progress";

const kinds: { kind: GenerationKind; label: MessageKey }[] = [{ kind: "sermon", label: "sermonEnglish" }, { kind: "sharing", label: "sermonSharing" }];
export function BulletinSermonSource({ content, date, onChange, onBusy, ai = true }: { ai?: boolean; content: BulletinContent; date: string; onChange: (content: BulletinContent) => void; onBusy: (busy: boolean) => void }) {
  const { t, locale } = useLanguage();
  const [list, setList] = useState<SermonSummary[] | null>(null), [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Sermon | null>(null);
  const [message, setMessage] = useState<MessageKey | null>(null);
  const [busy, setBusy] = useState<GenerationKind | "load" | null>(null);
  const [results, setResults] = useState<Partial<Record<GenerationKind, GenerationCandidate>>>({});
  const run = useRef<string | null>(null);
  const retry = useRef<{ id: string; context: string } | undefined>(undefined);
  const generation = useBulletinProgress();
  const currentContent = useRef(content);
  const context = `${selected?.id}:${selected?.version}:${date}`;
  const progress = generation.progress?.context === context ? generation.progress : undefined;
  const latestContext = useRef(context);
  useEffect(() => { currentContent.current = content; latestContext.current = context; }, [content, context]);
  useEffect(() => { let active = true; void listSermons().then(result => { if (active) { setList(result.error ? null : result.sermons); if (result.error) setMessage("sermonLoadFailed"); } }).catch(() => { if (active) setMessage("sermonLoadFailed"); }); return () => { active = false; }; }, []);
  async function refresh() {
    try { const result = await listSermons(); setList(result.error ? null : result.sermons); if (result.error) setMessage("sermonLoadFailed"); }
    catch { setMessage("sermonLoadFailed"); }
  }
  async function select(id: string) {
    if (!id) { setSelected(null); setResults({}); return; }
    setBusy("load"); onBusy(true);
    try { const result = await getSermon(id); if (result.sermon) {
      setSelected(result.sermon); setMessage(null);
      if (!ai) return;
      const recovered = await getPreparedBulletinParts(id, result.sermon.version, date);
      const next: Partial<Record<GenerationKind, GenerationCandidate>> = {};
      for (const candidate of recovered.candidates) if (!next[candidate.kind]) next[candidate.kind] = candidate;
      setResults(next);
    } else setMessage("sermonLoadFailed"); }
    catch { setMessage("sermonLoadFailed"); }
    finally { setBusy(null); onBusy(false); }
  }
  async function applySelected(reflectionOnly: boolean, generated?: GenerationCandidate) {
    if (!selected || busy) return;
    if (selected.data.date !== date && (reflectionOnly || !confirm(t("sermonDateMismatch")))) return;
    if (!confirm(t(reflectionOnly ? "sermonReflectionConfirm" : "sermonApplyConfirm"))) return;
    setBusy("load"); onBusy(true);
    try {
      const current = await getSermon(selected.id);
      if (!current.sermon || current.sermon.version !== selected.version || current.sermon.state !== "ready") { setMessage("sermonConflict"); return; }
      if (reflectionOnly) {
        const next = cloneBulletinData(currentContent.current);
        const candidates = generated?.rows ?? discussionRows(current.sermon.data);
        const reflection = candidates.find(row => row.title === "묵상하기");
        if (!reflection) { setMessage("pdfConflict"); return; }
        try { next.sections[2].rows = mergeDiscussion(next.sections[2].rows, [reflection]); }
        catch { setMessage("pdfConflict"); return; }
        onChange(next);
      } else onChange(applySermon(currentContent.current, current.sermon));
      setMessage("pdfApplied");
    } catch { setMessage("sermonLoadFailed"); }
    finally { setBusy(null); onBusy(false); }
  }
  async function generate(kind: GenerationKind) {
    if (!selected || busy || run.current) return;
    if (selected.data.date !== date && !confirm(t("sermonDateMismatch"))) return;
    const startedContext = context;
    const attempt = `${startedContext}:${kind}`;
    const id = retry.current?.context === attempt ? retry.current.id : newUuid();
    run.current = id; setBusy(kind); onBusy(true); setMessage(null);
    try {
      const result = await generation.prepare({ id, sermonId: selected.id, version: selected.version, date, kind }, startedContext);
      if (run.current !== id || latestContext.current !== startedContext) return;
      retry.current = result.error === "bulletinAiRunning" ? { id, context: attempt } : undefined;
      if (result.candidate) setResults(old => ({ ...old, [kind]: result.candidate }));
      else setMessage(result.error ?? "sermonGenerateFailed");
    } catch { if (run.current === id) { retry.current = { id, context: attempt }; setMessage("bulletinAiConnection"); } }
    finally { if (run.current === id) { run.current = null; setBusy(null); onBusy(false); } }
  }
  async function cancelGeneration() {
    const id = run.current;
    if (!id || !busy || busy === "load") return;
    run.current = null;
    const cancelled = await generation.cancel(id);
    retry.current = cancelled ? undefined : { id, context: `${context}:${busy}` };
    setBusy(null); onBusy(false); setMessage(cancelled ? "sermonCancelled" : "bulletinAiConnection");
  }
  const prepared = list?.filter(item => item.state === "ready") ?? [];
  const search = query.trim().toLowerCase();
  const ready = prepared.filter(item => `${item.date} ${item.title} ${item.preacher}`.toLowerCase().includes(search));
  const sourceUpdate = content.sermonSource && list?.find(item => item.id === content.sermonSource!.id && item.version !== content.sermonSource!.version);
  return <section className={styles.section} lang={locale}>
    <div className="bulletin-heading"><h3>{t("sermonSelect")}</h3><Link href="/sermons" target="_blank" rel="noopener noreferrer">{t("sermons")}</Link></div>
    {content.sermonSource ? <p>{content.sermonSource.date} · {content.sermonSource.title} · v{content.sermonSource.version}</p> : null}
    {sourceUpdate ? <p role="status">{t("sermonSourceUpdated")}</p> : null}
    <label>{t("sermonSearch")}<input type="search" value={query} disabled={Boolean(busy)} onChange={e => setQuery(e.target.value)} /></label>
    {list && !ready.length && <ListEmptyState inline={Boolean(search)}
      message={t(prepared.length ? "sermonNoMatches" : "sermonNone")} />}
    <div className={styles.actions}><label className={styles.field}>{t("sermonChoose")}<select value={selected?.id ?? ""} disabled={Boolean(busy)} onChange={e => void select(e.target.value)}>
      <option value="">{t("sermonChoose")}</option>
      {selected && !ready.some(row => row.id === selected.id) ? <option value={selected.id}>{selected.data.date} · {selected.data.title}</option> : null}
      {ready.sort((a, b) => Number(b.date === date) - Number(a.date === date)).map(row => <option key={row.id} value={row.id}>{row.date} · {row.title} · {row.preacher}</option>)}
    </select></label><button type="button" className="secondary-button action-icon" disabled={Boolean(busy)} title={t("sermonRefresh")} aria-label={t("sermonRefresh")} onClick={() => void refresh()}><RefreshCw size={17} /></button></div>
    {selected ? <>
      <p>{selected.data.passage} · {selected.data.preacher}</p>
      <div className={styles.actions}>
        <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void applySelected(false)}>{t("sermonApply")}</button>
        {date === selected.data.date && <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void applySelected(true)}>{t("sermonReflectionOnly")}</button>}
      </div>
      {ai && <div className={styles.generationActions}>{kinds.map(({ kind, label }) => <div key={kind}>
        <AiSkillGuide kind={kind} />
        <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void generate(kind)}><Sparkles size={16} />{t(busy === kind ? "sermonGenerating" : label)}</button>
      </div>)}</div>}
      {progress ? <AiGenerationProgress key={progress.attempt} task={progress.kind === "sermon" ? "sermonEnglish" : "sermonSharing"}
        steps={bulletinProgressSteps(progress.kind)} step={progress.step} state={progress.state}
        message={progress.message ? t(progress.message) : undefined}
        cancel={progress.state === "active" ? () => void cancelGeneration() : undefined} /> : null}
    </> : null}
    {message ? <p role="status">{t(message)}</p> : null}
    {kinds.map(({ kind, label }) => { const result = results[kind]; if (!result || result.context?.date !== date || result.context.sermonId !== selected?.id || result.context.version !== selected?.version) return null;
      return <details key={`${context}-${kind}`} open><summary>{t("sermonReview")} · {t(label)}</summary>
        <div className={styles.result}>
          {result.preparedAt ? <time>{new Date(result.preparedAt).toLocaleString(locale === "ko" ? "ko-KR" : "en-US", { timeZone: "America/Los_Angeles", hour12: true })}</time> : null}
          {result.englishSermon ? <><h3>{result.englishSermon.title}</h3><p>{result.scriptureEnglish}</p><p>{result.englishSermon.text}</p></> : null}
          {result.rows?.map(row => <article key={row.id}><h3>{row.title} / {row.en?.title?.value}</h3><p>{row.body}</p><p lang="en">{row.en?.body?.value}</p>{row.reflectionNotes?.map(note => <p key={note.text}>{note.note}</p>)}</article>)}
          {result.events?.map(row => <p key={row.id}>{row.schedule?.date} · {row.schedule?.allDay ? t("sermonAllDay") : formatClockTime(row.schedule?.time, locale) || t("sermonUnknownTime")} · {row.title}</p>)}
          {result.warnings.length ? <><h3>{t("sermonWarnings")}</h3><ul>{result.warnings.map((warning, index) => <li key={index}>{warning}</li>)}</ul></> : null}
        </div>
        {kind === "sharing" && date === selected?.data.date && <button type="button" className="secondary-button" disabled={Boolean(busy)} onClick={() => void applySelected(true, result)}>{t("sermonReflectionOnly")}</button>}
        <button className="primary-button" type="button" disabled={Boolean(busy)} onClick={() => {
          if (!confirm(t("sermonReplaceConfirm"))) return;
          const next = cloneBulletinData(content);
          if (result.englishSermon) {
            next.englishSermon = result.englishSermon;
            for (const row of next.sections[0].rows) {
              const value = row.title === "말씀" && row.body === selected?.data.title ? result.englishSermon.title
                : isScriptureRow(row) && row.body === selected?.data.passage ? result.scriptureEnglish : undefined;
              if (value) row.en = { ...row.en, body: { source: row.body, value } };
            }
          }
          if (result.rows) next.sections[kind === "sharing" ? 2 : 1].rows = result.rows.map(row => {
            const prior = kind === "announcements" ? content.sections[1].rows.find(item => item.id === row.id) : undefined;
            return prior ? { ...row, announcementPriority: prior.announcementPriority, deadlineDate: prior.deadlineDate } : row;
          });
          if (result.events) {
            const events = [...next.sections[3].rows.filter(row => !row.schedule?.sourceId && !row.id.startsWith("calendar-sheet-")), ...result.events];
            if (events.length > 50) { setMessage("sermonGenerateFailed"); return; }
            next.sections[3].rows = events;
          }
          if (selected) next.sermonSource = { id: selected.id, version: selected.version, date: selected.data.date, title: selected.data.title };
          onChange(next); setResults(old => ({ ...old, [kind]: undefined }));
        }}>{t("sermonApplyResult")}</button>
      </details>;
    })}
  </section>;
}
