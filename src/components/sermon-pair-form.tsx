"use client";

import { useMemo, useRef, useState } from "react";
import { Check, ChevronDown, FileCheck2, FileText, LoaderCircle, PencilLine, Upload } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import { reviewSermonPair, type SermonPair } from "@/lib/sermon-submission";
import type { SermonInput } from "@/lib/sermons";
import { useLanguage } from "./language-provider";
import { AiSkillGuide } from "./ai-skill-guide";
import styles from "./sermon-workflow.module.css";

const slots = { manuscript: "pdfManuscript", group: "pdfGroup" } as const;
type Slot = keyof typeof slots;

export function SermonPairForm({ initial, pending, onDirty, submit, manual }: {
  initial: SermonInput; pending: boolean; onDirty: () => void;
  submit: (pair: SermonPair, report: (message: MessageKey, saved: boolean) => void) => void;
  manual: (data: SermonInput) => void;
}) {
  const { t } = useLanguage();
  const [date, setDate] = useState(initial.date);
  const [preacher, setPreacher] = useState(initial.preacher);
  const [files, setFiles] = useState<Partial<Pick<SermonPair, Slot>>>({});
  const [error, setError] = useState<MessageKey>();
  const [saved, setSaved] = useState(false);
  const [reading, setReading] = useState<Slot>();
  const input = useRef<HTMLInputElement>(null);
  const target = useRef<Slot>("manuscript");
  const pair = useMemo(() => files.manuscript && files.group ?
    { date, preacher, manuscript: files.manuscript, group: files.group } : undefined, [date, preacher, files]);
  const review = useMemo(() => pair && reviewSermonPair(pair), [pair]);
  const data = review?.data;
  function changed() {
    setError(undefined);
    setSaved(false);
    onDirty();
  }
  async function read(slot: Slot, file: File) {
    changed();
    setReading(slot);
    setFiles(old => ({ ...old, [slot]: undefined }));
    try {
      const { readSermonPdf } = await import("@/lib/read-sermon-pdf");
      const text = await readSermonPdf(file);
      setFiles(old => ({ ...old, [slot]: { filename: file.name, text } }));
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
    submit(pair, (message, stored) => { setError(message); setSaved(stored); });
  }}>
    <fieldset className={styles.fields} disabled={pending || Boolean(reading)}>
      <div className={styles.columns}>
        <label>{t("sermonDate")}<input type="date" required value={date} onChange={e => { changed(); setDate(e.target.value); }} /></label>
        <label>{t("sermonPreacher")}<input required maxLength={120} value={preacher} onChange={e => { changed(); setPreacher(e.target.value); }} /></label>
      </div>
      <input type="file" hidden style={{ display: "none" }} ref={input} accept=".pdf,application/pdf"
        onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void read(target.current, file);
        }} />
      <div className={styles.uploads}>
        {(["manuscript", "group"] as const).map(slot => {
          const current = files[slot];
          const Icon = reading === slot ? LoaderCircle : current ? FileCheck2 : FileText;
          return <button type="button" key={slot} onClick={() => { target.current = slot; input.current?.click(); }}>
            <Icon size={22} aria-hidden />
            <span>{t(slots[slot])}
              {current && <small>{current.filename}</small>}
              {reading === slot && <small role="status">{t("pdfReading")}</small>}
            </span>
            {current ? <PencilLine size={16} aria-hidden /> : <Upload size={16} aria-hidden />}
          </button>;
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
              <h3>{i + 1}. {point.text.replace(point.answer, () => "‘" + point.answer + "’")}</h3>{point.note}
            </div>)}
            <h3>{t("sermonApplications")}</h3>{data.applications}
            <h3>{t("sermonManuscript")}</h3>{data.manuscript}
          </div>
        </details>
      </div>}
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
