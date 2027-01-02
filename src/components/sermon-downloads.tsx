"use client";

import { useRef, useState } from "react";
import { Download, LoaderCircle, Search, Upload } from "lucide-react";
import { archiveOriginals, downloadOriginal, existingOriginals, originalPath, type SermonPdfRow } from "@/lib/sermon-originals";
import { matchesSermonOriginal, type PdfMode } from "@/lib/sermon-pdf";
import type { Sermon } from "@/lib/sermons";
import type { MessageKey } from "@/lib/i18n";
import { CollectionHeading } from "./collection-heading";
import { MemberNames } from "./member-name";
import { useLanguage } from "./language-provider";
import styles from "./sermon-workflow.module.css";

const labels = { manuscript: "pdfManuscript", group: "pdfGroup" } as const;

export function DownloadButton({ file }: { file: SermonPdfRow }) {
  const { t } = useLanguage();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const Icon = busy ? LoaderCircle : Download;
  return <div className={styles.originalAction}>
    <button type="button" disabled={busy} aria-busy={busy}
      aria-label={t(labels[file.kind]) + " · " + file.day + " · " + t("pdfGet")}
      onClick={async () => {
        setFailed(false); setBusy(true);
        try { await downloadOriginal(file, file.kind, file.day); }
        catch { setFailed(true); }
        finally { setBusy(false); }
      }}>
      <Icon size={18} aria-hidden />{t(labels[file.kind])}
    </button>
    {failed && <small role="alert">{t("pdfGetFailed")}</small>}
  </div>;
}

export function SermonDownloads({ files, kinds, failed, day }: {
  files: SermonPdfRow[]; kinds: PdfMode[]; failed?: boolean; day?: string;
}) {
  const { t, locale } = useLanguage();
  const [query, setQuery] = useState(day ?? "");
  const term = query.trim().toLowerCase();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const bySermon = new Map<string, SermonPdfRow[]>();
  for (const file of files) {
    if (!kinds.includes(file.kind)) continue;
    if (term && ![file.day, file.day.replaceAll("-", "."), file.day.replaceAll("-", "/"),
      date.format(new Date(file.day)), file.title, file.preacher].some(field => field.toLowerCase().includes(term))) continue;
    bySermon.set(file.id, [...(bySermon.get(file.id) ?? []), file]);
  }
  return <div className={styles.workspace} lang={locale}>
    <CollectionHeading eyebrow="WORSHIP" title={t("sermons")} />
    <section className={styles.library} aria-label={t("pdfOriginals")}>
      <p className="editor-notice">{t(kinds.length === 2 ? "pdfBothInfo" : kinds[0] === "group" ? "pdfGroupInfo" : "pdfServiceInfo")}</p>
      {!!files.length && <label className={styles.search}>
        <Search size={18} aria-hidden />
        <input type="search" aria-label={t("sermonSearch")} placeholder={t("sermonSearch")}
          value={query} onChange={event => setQuery(event.target.value)} />
      </label>}
      {failed ? <p role="alert">{t("sermonLoadFailed")}</p> : bySermon.size ?
        <ul className={styles.libraryList}>
          {Array.from(bySermon.values()).map(rows => {
            const sermon = rows[0];
            return <li className={styles.originalRow} key={sermon.id}>
              <time dateTime={sermon.day}>{date.format(new Date(sermon.day))}</time>
              <h2>{sermon.title}</h2>
              <span className={styles.byline}><MemberNames names={sermon.preacher} freeText /></span>
              <div className={styles.originalActions}>
                {rows.map(file => <DownloadButton file={file} key={originalPath(file, file.kind)} />)}
              </div>
            </li>;
          })}
        </ul> : <p role="status" className={styles.empty}>{t(term && files.length ? "sermonNoMatches" : "pdfNone")}</p>}
    </section>
  </div>;
}

export function AttachOriginals({ sermon, disabled, onStored }: {
  sermon: Sermon; disabled: boolean; onStored: (kind: PdfMode) => void;
}) {
  const { t } = useLanguage();
  const [stored, setStored] = useState<PdfMode[]>();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<MessageKey>();
  const picker = useRef<HTMLInputElement>(null);
  const target = useRef<PdfMode>("manuscript");
  async function attach(kind: PdfMode, file: File) {
    setBusy(true); setMessage(undefined);
    try {
      const { readSermonPdf } = await import("@/lib/read-sermon-pdf");
      if (!matchesSermonOriginal(sermon.data, file.name, await readSermonPdf(file), kind)) {
        setMessage("pdfOriginalMismatch");
        return;
      }
      if (!window.confirm(t("pdfConfirmShare"))) return;
      await archiveOriginals(sermon, { [kind]: file }, onStored);
      setStored(old => [...(old ?? []), kind]);
      setMessage("pdfOriginalSaved");
    } catch { setMessage("pdfOriginalError"); }
    finally { setBusy(false); }
  }
  return <details data-skip-return className={styles.pdfReview} onToggle={async event => {
    if (!event.currentTarget.open || busy || stored) return;
    setMessage(undefined); setBusy(true);
    try { setStored(await existingOriginals(sermon)); }
    catch { setMessage("sermonLoadFailed"); }
    finally { setBusy(false); }
  }}>
    <summary>{t("pdfOriginals")}</summary>
    <p className="editor-notice">{t("pdfShareNotice")}</p>
    <input type="file" hidden ref={picker} accept=".pdf,application/pdf" onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = "";
      if (file) void attach(target.current, file);
    }} />
    {stored && <div className={styles.originalActions}>
      {(["manuscript", "group"] as const).map(kind => stored.includes(kind)
        ? <DownloadButton key={kind} file={{ id: sermon.id, version: sermon.version, kind,
            day: sermon.data.date, title: sermon.data.title, preacher: sermon.data.preacher }} />
        : <div className={styles.originalAction} key={kind}>
          <button type="button" disabled={disabled || busy} onClick={() => { target.current = kind; picker.current?.click(); }}>
            <Upload size={18} aria-hidden />{t(labels[kind])} · {t("pdfAttach")}
          </button>
        </div>)}
    </div>}
    {busy && <LoaderCircle size={18} aria-hidden />}
    {message && <p role="status">{t(message)}</p>}
  </details>;
}
