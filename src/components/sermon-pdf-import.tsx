"use client";

import { useRef, useState } from "react";
import { FileUp, LoaderCircle, X } from "lucide-react";
import { discussionRows, normalizePassage, parseSermonPdf, parts, pdfDate, type DiscussionPart, type PdfMode } from "@/lib/sermon-pdf";
import type { MessageKey } from "@/lib/i18n";
import { useLanguage } from "./language-provider";
import styles from "./sermon-workflow.module.css";

type Source = ReturnType<typeof parseSermonPdf>;
const labels = { introduction: "sermonIntroduction", reflections: "sermonReflection", applications: "sermonApplications" } as const;
const errors = ["pdfFile", "pdfText", "pdfFormat"] as const;

export function SermonPdfImport({ date, title, passage, bulletin = false, disabled, onApply }: {
  date: string; title: string; passage: string; bulletin?: boolean; disabled?: boolean;
  onApply: (source: Source, selected: DiscussionPart[]) => boolean;
}) {
  const { t } = useLanguage();
  const input = useRef<HTMLInputElement>(null);
  const mode = useRef<PdfMode>("group");
  const [reading, setReading] = useState(false);
  const [status, setStatus] = useState<MessageKey | null>(null);
  const [review, setReview] = useState<{ source: Source; date: string } | null>(null);
  const [selected, setSelected] = useState<DiscussionPart[]>([]);
  const source = review?.source;
  const wrongDate = review?.date && review.date !== date;
  const wrongPassage = source?.mode === "group" && source.passage && passage && normalizePassage(passage)?.passage !== source.passage;
  const wrongTitle = source?.mode === "group" && source.title && title && title.trim() !== source.title;
  async function read(file: File) {
    setReading(true); setStatus(null); setReview(null);
    try {
      const { readSermonPdf } = await import("@/lib/read-sermon-pdf");
      const source = parseSermonPdf(await readSermonPdf(file), mode.current);
      setReview({ source, date: pdfDate(file.name) });
      setSelected(["reflections"]);
    } catch (e) {
      setStatus(errors.find(key => e instanceof Error && e.message === key) ?? "pdfReadFailed");
    } finally { setReading(false); }
  }
  const upload = (kind: PdfMode) => <button type="button" className="secondary-button" disabled={disabled || reading}
    onClick={() => { mode.current = kind; input.current?.click(); }}>
    <FileUp size={16} aria-hidden />{t(kind === "group" ? "pdfGroup" : "pdfManuscript")}
  </button>;
  return <div className={styles.pdf}>
    <input type="file" hidden style={{display:"none"}} ref={input} accept=".pdf,application/pdf"
      onChange={event => { const file = event.currentTarget.files?.[0]; event.currentTarget.value = ""; if (file) void read(file); }} />
    <div className={styles.actions}>{!bulletin && upload("manuscript")}{upload("group")}</div>
    {reading && <span role="status"><LoaderCircle size={16} aria-hidden /> {t("pdfReading")}</span>}
    {status && <span role="status">{t(status)}</span>}
    {source && <div className={styles.pdfReview}>
      <div className="bulletin-heading"><strong>{date} · {t("pdfReview")}</strong>
        <button type="button" className="secondary-button action-icon" aria-label={t("close")} onClick={() => { setReview(null); setStatus(null); }}><X size={16} /></button>
      </div>
      <div>{source.title} {source.passage}</div>
      {wrongDate ? <p role="alert">{review.date} · {t("pdfWrongDate")}</p>
        : (wrongPassage || wrongTitle || !source.title || !source.passage || !review.date) && <p role="alert">{t("pdfMismatch")}</p>}
      {source.mode === "manuscript" ? <details><summary>{t("sermonManuscript")}</summary><div className={styles.result}>{source.manuscript}</div></details>
        : discussionRows(source.discussion).map((row, index) => {
          const part = parts[index];
          if (!row.body) return null;
          return <div key={part}>
            <label className={styles.pdfOption}><input type="checkbox" checked={selected.includes(part)}
              onChange={e => setSelected(e.target.checked ? [...selected, part] : selected.filter(key => key !== part))} />{t(labels[part])}</label>
            {part === "reflections" ? <div className={styles.pdfText}>{row.body}</div> :
              <details><summary>{row.body.slice(0, 40)}{row.body.length > 40 ? "…" : ""}</summary><div className={styles.pdfText}>{row.body}</div></details>}
            {row.reflectionNotes?.map(({ text, note }) => <details key={text}><summary>{text.split(".")[0]}. {t("sermonNote")}</summary><p>{note}</p></details>)}
          </div>;
        })}
      <small>{t(bulletin ? "pdfBulletinReview" : source.mode === "group" ? "pdfNotesReview" : "pdfSourceReview")}</small>
      <button className="primary-button" type="button" disabled={disabled || Boolean(wrongDate) || (source.mode === "group" && !selected.length)} onClick={() => {
        if (!onApply(source, selected)) { setStatus("pdfConflict"); return; }
        setStatus("pdfApplied"); setReview(null);
      }}>{t("pdfApply")}</button>
    </div>}
  </div>;
}
