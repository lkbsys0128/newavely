"use client";

import { MemberNames } from "@/components/member-name";
import { BookOpen, ChevronRight, CircleCheck, PencilLine, Search } from "lucide-react";
import type { SermonSummary } from "@/app/sermons/actions";
import { useLanguage } from "./language-provider";
import { WaveLine } from "./wave-line";
import styles from "./sermon-workflow.module.css";

export function SermonLibrary({ list, query, onQuery, onOpen, pending, selectedId, loadError }: {
  list: SermonSummary[];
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
  function openProps(item: SermonSummary) {
    return { disabled: pending, "aria-current": selectedId === item.id, onClick: () => onOpen(item.id) };
  }
  return <section className={styles.library} aria-label={t("sermonRecent")} aria-busy={pending}>
    {list.length > 0 && <label className={styles.search}>
      <Search size={18} aria-hidden />
      <input type="search" aria-label={t("sermonSearch")} placeholder={locale === "en" ? "Date, title or preacher" : t("sermonSearch")}
        value={query} onChange={event => onQuery(event.target.value)} />
    </label>}
    {featured && <button type="button" className={styles.featured} {...openProps(featured)}>
      <WaveLine />
      <span className={styles.featuredMeta}>
        <time dateTime={featured.date}><BookOpen size={18} aria-hidden />{date.format(new Date(featured.date))}</time>
        {status(featured)}
      </span>
      <strong>{featured.title}</strong>
      <span className={styles.byline}><MemberNames names={featured.preacher} freeText inline /></span>
      <ChevronRight className={styles.arrow} size={19} aria-hidden />
    </button>}
    {rows.length > 0 && <div>
      <h2 className={styles.archiveTitle}>{t(term ? "sermonResults" : "sermonEarlier")}</h2>
      <ul className={styles.libraryList}>
        {rows.map(item => <li key={item.id}>
          <button type="button" className={styles.entry} {...openProps(item)}>
            <time dateTime={item.date} aria-label={date.format(new Date(item.date))}>
              {item.date.slice(5).replace("-", ".")}<small>{item.date.slice(0, 4)}</small>
            </time>
            <span className={styles.details}>
              <strong>{item.title}</strong>
              <span className={styles.meta}><span className={styles.byline}><MemberNames names={item.preacher} freeText inline /></span>{status(item)}</span>
            </span>
            <ChevronRight className={styles.arrow} size={17} aria-hidden />
          </button>
        </li>)}
      </ul>
    </div>}
    {!matches.length && !loadError && <p role="status" className={styles.empty}>
      {t(term ? "sermonNoMatches" : "sermonEmpty")}
    </p>}
  </section>;
}
