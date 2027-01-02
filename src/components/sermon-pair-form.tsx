"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, ClipboardPaste, FileCheck2, FileText, LoaderCircle, PencilLine, Upload } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import { identifySermonPdfs } from "@/lib/sermon-pdf";
import { reviewSermonPair, type SermonPair } from "@/lib/sermon-submission";
import type { OriginalFiles } from "@/lib/sermon-originals";
import type { SermonInput } from "@/lib/sermons";
import { useLanguage } from "./language-provider";
import { AiSkillGuide } from "./ai-skill-guide";
import styles from "./sermon-workflow.module.css";

const slots = { manuscript: "pairManuscript", group: "pairGroup" } as const;
type Slot = keyof typeof slots;

export function SermonPairForm({ initial, pending, onDirty, submit, manual }: {
  initial: SermonInput; pending: boolean; onDirty: () => void;
  submit: (pair: SermonPair, originals: OriginalFiles, report: (message: MessageKey, saved: boolean) => void) => void;
  manual: (data: SermonInput) => void;
}) {
  const { t } = useLanguage();
  const [date, setDate] = useState(initial.date);
  const [preacher, setPreacher] = useState(initial.preacher);
  const [files, setFiles] = useState<Partial<Pick<SermonPair, Slot>>>({});
  const [pasting, setPasting] = useState({ manuscript: false, group: false });
  const [texts, setTexts] = useState({ manuscript: "", group: "" });
  const [error, setError] = useState<MessageKey>();
  const [saved, setSaved] = useState(false);
  const [reading, setReading] = useState<Slot>();
  const originals = useRef<OriginalFiles>({});
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<Slot>("manuscript");
  const pair = useMemo(() => {
    function source(slot: Slot) {
      if (!pasting[slot]) return files[slot];
      const text = texts[slot];
      return text.length <= 60000 && text.trim() ? { filename: "", text } : undefined;
    }
    const manuscript = source("manuscript"), group = source("group");
    if (manuscript && group) return { date, preacher, manuscript, group };
  }, [date, preacher, files, pasting, texts]);
  const review = useMemo(() => pair && reviewSermonPair(pair), [pair]);
  const data = review?.data;
  function changed() {
    setError(undefined);
    setSaved(false);
    onDirty();
  }
  const bothPdf = !pasting.manuscript && !pasting.group;
  async function read(slot: Slot, selected: File[]) {
    changed();
    // A failed replacement must not leave the previous pair ready to submit.
    delete originals.current[slot];
    setFiles(old => ({ ...old, [slot]: undefined }));
    if (selected.length > (bothPdf ? 2 : 1)) return setError("pairSelectError");
    setReading(slot);
    try {
      const { readSermonPdf } = await import("@/lib/read-sermon-pdf");
      const extract = async (file: File) => ({ filename: file.name, text: await readSermonPdf(file) });
      // Release the first PDF worker before opening another on mobile.
      const first = await extract(selected[0]);
      if (selected.length === 1) {
        originals.current[slot] = selected[0];
        setFiles(old => ({ ...old, [slot]: first }));
      } else {
        const sources = identifySermonPdfs(first, await extract(selected[1]));
        if (!sources) return setError("pairSelectError");
        originals.current = sources.manuscript === first
          ? { manuscript: selected[0], group: selected[1] }
          : { manuscript: selected[1], group: selected[0] };
        setFiles(sources);
      }
    } catch (e) {
      const key = e instanceof Error ? e.message : "";
      setError(key === "pdfFile" || key === "pdfText" ? key : "pdfReadFailed");
    } finally { setReading(undefined); }
  }
  const problem = error ?? review?.error;
  return <form className="management-form" aria-busy={pending} onSubmit={event => {
    event.preventDefault();
    if (!pair || !data || pending || reading) return;
    setError(undefined);
    submit(pair, {
      manuscript: pasting.manuscript ? undefined : originals.current.manuscript,
      group: pasting.group ? undefined : originals.current.group,
    }, (message, stored) => { setError(message); setSaved(stored); });
  }}>
    <fieldset className={styles.fields} disabled={pending || Boolean(reading)}>
      <div className={styles.columns}>
        <label>{t("sermonDate")}<input type="date" required value={date} onChange={e => { changed(); setDate(e.target.value); }} /></label>
        <label>{t("sermonPreacher")}<input required maxLength={120} value={preacher} onChange={e => { changed(); setPreacher(e.target.value); }} /></label>
      </div>
      <input type="file" hidden style={{ display: "none" }} ref={input} accept=".pdf,application/pdf" multiple={bothPdf}
        onChange={event => {
          const selected = Array.from(event.currentTarget.files ?? []);
          event.currentTarget.value = "";
          if (selected.length) void read(target.current, selected);
        }} />
      {bothPdf && !files.manuscript && !files.group && !reading && <p className="editor-notice">{t("pairChooseBoth")}</p>}
      <div className={styles.uploads}>
        {(["manuscript", "group"] as const).map(slot => {
          const current = files[slot];
          const Icon = reading === slot ? LoaderCircle : current ? FileCheck2 : Upload;
          const label = t(slots[slot]);
          return <div className={styles.source} key={slot}>
            <div className={styles.sourceHeading}>
              <strong>{label}</strong>
              <div className={styles.sourceModes} role="group" aria-label={label}>
                {[false, true].map(text => <button key={String(text)} type="button"
                  aria-pressed={pasting[slot] === text} onClick={() => {
                    if (pasting[slot] === text) return;
                    changed();
                    setPasting(old => ({ ...old, [slot]: text }));
                  }}>
                  {text ? <ClipboardPaste size={16} aria-hidden /> : <FileText size={16} aria-hidden />}
                  {text ? t("pairPaste") : "PDF"}
                </button>)}
              </div>
            </div>
            {pasting[slot] ? <>
              <textarea aria-label={label} rows={slot === "group" ? 7 : 5} required
                placeholder={t(slot === "group" ? "pairGroupExample" : "pairManuscriptExample")}
                value={texts[slot]} onChange={event => {
                  const text = event.target.value;
                  changed();
                  setTexts(old => ({ ...old, [slot]: text }));
                }} />
              {texts[slot].length > 60000 && <small role="alert" className={styles.pairProblem}>{t("pairTextLimit")}</small>}
            </> : <button type="button" className={styles.fileSelect}
              aria-label={label + " · " + (current?.filename ?? t("pairChoose"))}
              onClick={() => { target.current = slot; input.current?.click(); }}>
              <Icon size={18} aria-hidden />
              <span>{reading === slot ? t("pdfReading") : current?.filename ?? t("pairChoose")}</span>
              {current && <PencilLine size={16} aria-hidden />}
            </button>}
          </div>;
        })}
      </div>
      {data && <div className={styles.pairReview}>
        <h2>{data.title}</h2>
        <span>{data.passage}</span>
        {review.checkDate && <small>{t("pairCheckDate")}</small>}
        <details>
          <summary>{t("pdfReview")}<ChevronDown size={16} aria-hidden /></summary>
          <div className={styles.result}>
            <h3>{t("sermonIntroduction")}</h3>{data.introduction}
            {data.reflections.map((point, i) => <div key={i}>
              <h3>{i + 1}. {point.answer ? point.text.replace(point.answer, () => "‘" + point.answer + "’") : point.text}</h3>{point.note}
            </div>)}
            <h3>{t("sermonApplications")}</h3>{data.applications}
            <h3>{t("sermonManuscript")}</h3>{data.manuscript}
          </div>
        </details>
      </div>}
      {data && (pair?.manuscript.filename || pair?.group.filename) &&
        <p className="editor-notice">{t("pdfShareNotice")}</p>}
      <AiSkillGuide kind="sermonPair" />
      <p className="editor-notice">{t("pairNotice")}</p>
      {problem && <p role="alert" className={styles.pairProblem}>{saved && t("pairSaved") + " "}{t(problem)}</p>}
      <div className={styles.pairActions}>
        <button type="button" className={styles.back} onClick={() => manual(data ?? { ...initial, date, preacher })}>
          <PencilLine size={16} aria-hidden />{t("createManual")}
        </button>
        <button className="primary-button" type="submit" disabled={!data || pending || Boolean(reading)}>
          {pending ? <LoaderCircle size={18} aria-hidden /> : <Check size={18} aria-hidden />}
          <span role="status">{t(pending ? "pairPreparing" : "pairSubmit")}</span>
        </button>
      </div>
    </fieldset>
  </form>;
}
