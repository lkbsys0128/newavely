"use client";

import { MemberNames } from "@/components/member-name";
import { BookOpen, CircleCheck, FileText, Pencil, PencilLine, Search } from "lucide-react";
import type { SermonSummary } from "@/app/sermons/actions";
import { useLanguage } from "./language-provider";
import type { PdfMode } from "@/lib/sermon-pdf";
import { DownloadButton } from "./sermon-downloads";
import { WaveLine } from "./wave-line";
import styles from "./sermon-workflow.module.css";

export type LibrarySermon = SermonSummary & { originals?: PdfMode[] };

export function SermonLibrary({ list, query, onQuery, onOpen, pending, selectedId, loadError, pdfLoadError }: {
  list: LibrarySermon[];
  pdfLoadError?: boolean;
  query: string;
  onQuery: (query: string) => void;
  onOpen: (id: string) => void;
  pending: boolean;
  selectedId?: string;
  loadError: boolean;
}) {
  const { t, locale } = useLanguage();
  const term = query.trim().toLowerCase();
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "long", timeZone: "UTC" });
  const matches = list.filter(item => !term ||
    [item.date, item.date.replaceAll("-", "."), item.date.replaceAll("-", "/"), date.format(new Date(item.date)), item.title, item.preacher]
      .join(" ").toLowerCase().includes(term)
  ).sort((a, b) => b.date.localeCompare(a.date));
  const featured = term ? undefined : matches[0];
  const rows = featured ? matches.slice(1) : matches;
  function status(item: SermonSummary) {
    const ready = item.state === "ready";
    const Icon = ready ? CircleCheck : PencilLine;
    return <span className={styles.status} data-state={item.state}>
      <Icon size={14} aria-hidden />{t(ready ? "sermonReady" : "sermonDraft")}
    </span>;
  }
  function edit(item: SermonSummary) {
    return <button type="button" className={styles.editSermon} disabled={pending}
      aria-label={[t("edit"), item.title, item.date].join(" · ")} onClick={() => onOpen(item.id)}>
      <Pencil size={15} aria-hidden />{t("edit")}
    </button>;
  }
  function downloads(item: LibrarySermon) {
    if (item.state !== "ready" || !item.originals) return null;
    if (!item.originals.length) return <span className={styles.noOriginals}>
      <FileText size={15} aria-hidden />{t("pdfNotAttached")}
    </span>;
    return <div className={styles.libraryFiles} role="group" aria-label={item.title + " · " + t("pdfOriginals")}>
      {(["manuscript", "group"] as const).map(kind => item.originals?.includes(kind) &&
        <DownloadButton key={item.id + "/" + item.version + "/" + kind} file={{
          id: item.id, version: item.version, day: item.date, title: item.title, preacher: item.preacher, kind,
        }} />)}
    </div>;
  }
  function credit(item: SermonSummary) {
    return <span className={styles.meta}>
      <span className={styles.byline}><MemberNames names={item.preacher} freeText inline /></span>
      {status(item)}
    </span>;
  }
  return <section className={styles.library} aria-label={t("sermonRecent")} aria-busy={pending}>
    {list.length > 0 && <label className={styles.search}>
      <Search size={18} aria-hidden />
      <input type="search" aria-label={t("sermonSearch")} placeholder={locale === "en" ? "Date, title or preacher" : t("sermonSearch")}
        value={query} onChange={event => onQuery(event.target.value)} />
    </label>}
    {pdfLoadError && <p role="alert">{t("pdfListFailed")}</p>}
    {featured && <article className={styles.featured} aria-current={selectedId === featured.id}>
      <WaveLine />
      <div className={styles.featuredMeta}>
        <time dateTime={featured.date}><BookOpen size={18} aria-hidden />{date.format(new Date(featured.date))}</time>
        {edit(featured)}
      </div>
      <strong>{featured.title}</strong>
      {credit(featured)}
      {downloads(featured)}
    </article>}
    {rows.length > 0 && <div>
      <h2 className={styles.archiveTitle}>{t(term ? "sermonResults" : "sermonEarlier")}</h2>
      <ul className={styles.libraryList}>
        {rows.map(item => <li key={item.id} className={styles.entry} aria-current={selectedId === item.id}>
          <time dateTime={item.date}>
            <span className="visually-hidden">{date.format(new Date(item.date))}</span>
            <span aria-hidden="true">{item.date.slice(5).replace("-", ".")}</span>
            <small aria-hidden="true">{item.date.slice(0, 4)}</small>
          </time>
          <div className={styles.details}>
            <strong>{item.title}</strong>
            {credit(item)}
          </div>
          {edit(item)}
          {downloads(item)}
        </li>)}
      </ul>
    </div>}
    {!matches.length && !loadError && <p role="status" className={styles.empty}>
      {t(term ? "sermonNoMatches" : "sermonEmpty")}
    </p>}
  </section>;
}
