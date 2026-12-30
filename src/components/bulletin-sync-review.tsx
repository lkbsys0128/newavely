"use client";

import { useMemo, useState } from "react";
import { Check, X } from "lucide-react";
import { safeBulletinUrl, type BulletinRow } from "@/lib/bulletin-content";
import { bulletinEventDates } from "@/lib/bulletin-calendar";
import { validAnnouncementDate } from "@/lib/bulletin-announcement-priority";
import { applyAnnouncementChanges, reviewAnnouncements, syncTranslation, type AnnouncementChange, type AnnouncementDraft } from "@/lib/bulletin-sync-review";
import { useLanguage } from "./language-provider";
import { formatClockTime } from "@/lib/clock-time";
import styles from "./bulletin-sync-review.module.css";

function Differences({ change, date }: { change: AnnouncementChange; date: string }) {
  const { t, locale } = useLanguage();
  const { before, after, previousDates, nextDates } = change;
  function linkedText(dates: BulletinRow[], parent: BulletinRow) {
    return dates.map(row => {
      const when = row.schedule
        ? [row.schedule.date, row.schedule.allDay ? t("sermonAllDay") : formatClockTime(row.schedule.time, locale) || t("sermonUnknownTime")].join(" ")
        : (validAnnouncementDate(date) && bulletinEventDates(row, date, date).join(", ")) || row.title;
      const custom = (["title", "body", "url"] as const).map(key => row[key] !== parent[key] && (row[key] || t("syncNoValue")));
      const english = (["title", "body"] as const).map(key =>
        syncTranslation(row, key) !== syncTranslation(parent, key) && (syncTranslation(row, key) || "EN: " + t("syncNoValue")));
      return [when, ...custom, ...english].filter(Boolean).join("\n");
    }).join("\n");
  }
  const fields = [
    { label: t("syncTitle"), old: before?.title, next: after.title, skip: !before },
    { label: t("syncBody"), old: before?.body, next: after.body },
    { label: t("syncTitle") + " · EN", old: before && syncTranslation(before, "title"), next: syncTranslation(after, "title") },
    { label: t("syncBody") + " · EN", old: before && syncTranslation(before, "body"), next: syncTranslation(after, "body") },
    { label: t("syncLink"), old: before?.url, next: after.url, link: true },
    { label: t("syncDates"), old: before && linkedText(previousDates, before), next: linkedText(nextDates, after), skip: !change.datesChanged },
  ];
  return fields.filter(field => !field.skip && ((field.old || "") !== field.next || (field.link && change.reviewLink))).map(field => {
    const display = (value?: string) => value && field.link && safeBulletinUrl(value)
      ? <a href={value} target="_blank" rel="noopener noreferrer">{value}</a>
      : value || t("syncNoValue");
    return <div key={field.label} className={styles.field}>
      <strong>{field.label}</strong>
      <div className={styles.values}>
        {before && <p><small>{t("syncBefore")}</small>{display(field.old)}</p>}
        <p>{before && <small>{t("syncAfter")}</small>}{display(field.next)}</p>
      </div>
    </div>;
  });
}

export function BulletinSyncReview({ draft, rows, dates, date, disabled, onApply, cancel }: {
  draft: AnnouncementDraft; rows: BulletinRow[]; dates: BulletinRow[]; date: string; disabled: boolean;
  onApply: (next: AnnouncementDraft) => void; cancel: () => void;
}) {
  const { t } = useLanguage();
  const { rows: current, dates: calendar } = draft;
  const review = useMemo(() => reviewAnnouncements({ rows: current, dates: calendar }, { rows, dates }),
    [current, calendar, rows, dates]);
  // A new import or a draft edit invalidates all prior approvals.
  const [selection, setSelection] = useState<{ review: typeof review; ids: string[] }>();
  const [approved, setApproved] = useState<AnnouncementChange[]>([]);
  const ids = selection?.review === review ? selection.ids : [];
  const { changes, unchanged, kept } = review;
  const selected = changes.filter(change => ids.includes(change.after.id));
  const all = selected.length === changes.length;
  const result = selected.length ? applyAnnouncementChanges(draft, selected, approved) : null;
  return <div className={styles.review}>
    <p>{t(changes.length ? "syncChoose" : "syncNoChanges")}</p>
    {changes.length > 0 && <>
      <div className={styles.summary}>
        <strong aria-live="polite">{selected.length} / {changes.length}</strong>
        <button type="button" disabled={disabled} onClick={() => {
          if (all) setApproved([]);
          setSelection({ review, ids: all ? [] : changes.map(c => c.after.id) });
        }}>
          {t(all ? "syncNone" : "syncAll")}
        </button>
      </div>
      <ul className={styles.list}>
        {changes.map(change => {
          const { id, title } = change.after;
          const checked = ids.includes(id);
          return <li key={id}>
            <label>
              <input type="checkbox" checked={checked} disabled={disabled} onChange={() => {
                if (checked) setApproved(approved.filter(item => item !== change));
                setSelection({ review, ids: checked ? ids.filter(value => value !== id) : [...ids, id] });
              }} />
              <span>{t(change.before ? "syncEdited" : "syncNew")}</span>
              <strong>{title}</strong>
            </label>
            <Differences change={change} date={date} />
            {change.reviewLink && <label className={styles.field}>
              <input type="checkbox" checked={checked && approved.includes(change)} disabled={disabled || !checked}
                aria-label={title + ": " + t("syncApproveLink")}
                onChange={e => setApproved(e.target.checked ? [...approved, change] : approved.filter(item => item !== change))} />
              <span>{t("syncApproveLink")}</span>
            </label>}
          </li>;
        })}
      </ul>
    </>}
    {kept.length > 0 && <details>
      <summary>{t("syncKept")} · {kept.length}</summary>
      <p>{t("syncKeptHint")}</p>
      <ul>{kept.map(row => <li key={row.id}>{row.title}</li>)}</ul>
    </details>}
    {unchanged.length > 0 && <details>
      <summary>{t("syncSame")} · {unchanged.length}</summary>
      <ul>{unchanged.map(row => <li key={row.id}>{row.title}</li>)}</ul>
    </details>}
    {selected.length > 0 && !result && <p role="alert">{t("bulletinSyncLimit")}</p>}
    <div className="bulletin-actions">
      <button type="button" className="secondary-button" disabled={disabled} onClick={cancel}><X size={16} />{t("bulletinSyncCancel")}</button>
      <button type="button" className="primary-button" disabled={disabled || !result} onClick={() => {
        if (result) onApply(result);
      }}><Check size={16} />{t("syncSelected")} ({selected.length})</button>
    </div>
  </div>;
}
