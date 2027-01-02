"use client";

import { MediaImage } from "./media-image";

import { PageShare } from "@/components/prayer-share";

import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import type { KeyboardEvent } from "react";
import { ChevronLeft, ChevronRight, ExternalLink } from "lucide-react";
import { useLanguage } from "./language-provider";
import { formatClockTime } from "@/lib/clock-time";
import { safeBulletinUrl, type BulletinRow } from "@/lib/bulletin-content";
import { bulletinCalendarKeyboardDate, bulletinEventDates, calendarDays, calendarMonth, pacificCalendarToday, sortBulletinEvents } from "@/lib/bulletin-calendar";
import styles from "./bulletin-calendar.module.css";
import { translatedBulletinRow } from "@/lib/bulletin-translation";

function subscribeToday(update: () => void) {
  document.addEventListener("visibilitychange", update);
  return () => document.removeEventListener("visibilitychange", update);
}
function serverToday() { return ""; }

export function BulletinCalendar({ rows, date, sharePublished = false }: { rows: BulletinRow[]; date: string; sharePublished?: boolean }) {
  const { locale, t } = useLanguage();
  const today = useSyncExternalStore(subscribeToday, pacificCalendarToday, serverToday);
  const [selection, setSelection] = useState<{ month: string; day: string } | null>(null);
  const month = selection?.month ?? calendarMonth(today || date);
  const selected = selection?.day ?? (today || date);
  const days = calendarDays(month);
  const gridRef = useRef<HTMLDivElement>(null);
  const pendingFocus = useRef<string | null>(null);
  const keyboardHintId = useId();
  useLayoutEffect(() => {
    if (pendingFocus.current !== selected) return;
    pendingFocus.current = null;
    gridRef.current?.querySelector<HTMLButtonElement>(`[data-date="${selected}"]`)?.focus();
  }, [selected, month]);
  function moveByKeyboard(event: KeyboardEvent<HTMLButtonElement>, day: string) {
    if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const next = bulletinCalendarKeyboardDate(day, event.key);
    if (!next) return;
    event.preventDefault();
    if (next === day) return;
    pendingFocus.current = next;
    setSelection({ month: calendarMonth(next), day: next });
  }
  const events = useMemo(() => rows.map(row => ({ row, dates: bulletinEventDates(row, date, month) })), [rows, date, month]);
  const byDay = new Map<string, BulletinRow[]>();
  for (const event of events) for (const day of event.dates) byDay.set(day, [...(byDay.get(day) ?? []), event.row]);
  const selectedRows = sortBulletinEvents(byDay.get(selected) ?? []);
  const undated = events.filter(event => event.dates.length === 0 && !/매주/.test(`${event.row.title}\n${event.row.body}`));
  const format = (value: string, options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", { timeZone: "UTC", ...options }).format(new Date(`${value}T00:00:00Z`));
  const move = (offset: number) => { const next = calendarMonth(month, offset); setSelection({ month: next, day: next }); };
  const details = (items: BulletinRow[]) => items.map(original => { const row = translatedBulletinRow(original, locale); return <article key={row.id} className={styles.event}>
    <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}><h4>{row.title}</h4>{sharePublished && <PageShare title={row.title} text={[row.title,row.schedule?.date || "",row.schedule?.allDay ? t("sermonAllDay") : formatClockTime(row.schedule?.time,locale),row.body].filter(Boolean).join("\n")} buildLink={origin=>new URL("/bulletin#calendar",origin).href} />}</div><p className={styles.person}>{row.schedule?.allDay ? t("sermonAllDay") : formatClockTime(row.schedule?.time, locale) || t("sermonUnknownTime")}</p>{row.person ? <p className={styles.person}>{row.person}</p> : null}
    {row.body ? <p>{row.body}</p> : null}
    {safeBulletinUrl(row.url) ? <a href={safeBulletinUrl(row.url)} target="_blank" rel="noopener noreferrer">{t("bulletinCalendarLink")}<ExternalLink size={14} aria-hidden="true" /></a> : null}
    {safeBulletinUrl(row.image, true) ? <MediaImage src={safeBulletinUrl(row.image, true)} alt={row.title} /> : null}
  </article>; });
  return <div className={styles.calendar} lang={locale}>
    <div className={styles.toolbar}>
      <h3 aria-live="polite">{format(month, { year: "numeric", month: "long" })}</h3>
      <div className={styles.controls}>
        <button type="button" title={t("bulletinCalendarPrevious")} aria-label={t("bulletinCalendarPrevious")} onClick={() => move(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
        <button type="button" className={styles.todayButton} onClick={() => { const current = pacificCalendarToday(); setSelection({ month: calendarMonth(current), day: current }); }}>{t("bulletinCalendarToday")}</button>
        <button type="button" title={t("bulletinCalendarNext")} aria-label={t("bulletinCalendarNext")} onClick={() => move(1)}><ChevronRight size={18} aria-hidden="true" /></button>
      </div>
    </div>
    <div className={styles.weekdays} aria-hidden="true">{Array.from({ length: 7 }, (_, index) => <span key={index}>{format(`2026-11-${String(index + 1).padStart(2, "0")}`, { weekday: "short" })}</span>)}</div>
    <span id={keyboardHintId} hidden>{locale === "ko" ? "방향키로 날짜 이동, Home과 End 키로 이번 주의 처음과 마지막 날짜로 이동합니다." : "Use arrow keys to move between dates, and Home or End to move to the first or last day of the week."}</span>
    <div ref={gridRef} className={styles.grid} role="group" aria-label={t("bulletinCalendarDates")} aria-describedby={keyboardHintId}>
      {days.map(day => {
        const count = byDay.get(day)?.length ?? 0;
        return <button key={day} type="button" data-tab-swipe="" data-date={day} tabIndex={selected === day ? 0 : -1} onKeyDown={event => moveByKeyboard(event, day)} className={styles.day} data-outside={day.slice(0, 7) !== month.slice(0, 7)} aria-current={day === today ? "date" : undefined} aria-pressed={selected === day}
          aria-label={`${format(day, { month: "long", day: "numeric", weekday: "long" })}${day === today ? `, ${t("bulletinCalendarToday")}` : ""}, ${t("bulletinCalendarEvents")} ${count}`}
          aria-controls="bulletin-calendar-details" onClick={() => setSelection({ month: calendarMonth(day), day })}>
          <span className={styles.number}>{Number(day.slice(8))}</span>
          <span className={styles.marker} aria-hidden="true">{count > 0 ? <><i />{count > 1 ? <small>{count}</small> : null}</> : null}</span>
        </button>;
      })}
    </div>
    <section id="bulletin-calendar-details" className={styles.details} aria-live="polite" aria-label={t("bulletinCalendarEvents")}>
      <div className={styles.detailHeading}><h3>{format(selected, { month: "long", day: "numeric", weekday: "long" })}</h3>{selected === today ? <span>{t("bulletinCalendarToday")}</span> : null}</div>
      {selectedRows.length ? details(selectedRows) : <p className={styles.empty}>{t("bulletinCalendarEmpty")}</p>}
    </section>
    {undated.length ? <section className={styles.details}><h3>{t("bulletinCalendarUndated")}</h3>{details(undated.map(event => event.row))}</section> : null}
  </div>;
}
