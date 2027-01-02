"use client";

import { PageShare } from "@/components/prayer-share";

import Link from "next/link";
import { ArrowDownRight, ArrowUpRight, ChevronDown, ChevronLeft, ChevronRight } from "lucide-react";
import { useId, useLayoutEffect, useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import type { Locale, MessageKey } from "@/lib/i18n";
import type { CalendarEvent } from "@/lib/types";
import { useLanguage } from "./language-provider";
import styles from "./calendar-workspace.module.css";

export type CalendarDay = {
  date: Date;
  dateKey: string;
  day: number;
  isCurrentMonth: boolean;
  isToday: boolean;
};

export type CalendarEventItem = {
  id: string;
  dateKey: string;
  type: "birthday" | "worship" | "custom";
  title: string;
  meta: string;
  description?: string;
  time?: string;
  href?: string;
  sourceEvent?: CalendarEvent;
  isPlanned?: boolean;
  bulletin?: boolean;
  externalUrl?: string;
};

export function calendarDate(dateKey: string) {
  return new Date(dateKey + "T12:00:00");
}

export function calendarDateKey(date: Date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

function formatDate(dateKey: string, locale: Locale, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat(locale, options).format(calendarDate(dateKey));
}

function calendarDayPath(dateKey: string) {
  return `/calendar?date=${encodeURIComponent(dateKey)}#calendar-selected-date`;
}

function openAgendaDay(event: MouseEvent<HTMLAnchorElement>, dateKey: string) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  // Keep this list entry for Back. Only in-place navigation retains the current page's parameters.
  const url = new URL(window.location.href);
  url.searchParams.set("date", dateKey);
  url.hash = "calendar-selected-date";
  try {
    history.replaceState({ ...history.state, calendarListDate: dateKey }, "");
    history.pushState({ calendarAgendaDate: dateKey }, "", url);
  } catch {
    // Leave the ordinary date link usable if the browser limits history writes.
    return;
  }
  event.preventDefault();
  window.dispatchEvent(new Event("hashchange"));
}

export function CalendarMonthHeading({ month, onMove, onToday }: {
  month: Date;
  onMove: (offset: number) => void;
  onToday: () => void;
}) {
  const { t, locale } = useLanguage();
  const label = new Intl.DateTimeFormat(locale, { month: "long", year: "numeric" }).format(month);

  return <header className={styles.monthHeading}>
    <h2 aria-live="polite">{label}</h2>
    <div className={styles.monthControls} role="group" aria-label={t("calendarMonthControls")}>
      <button type="button" onClick={onToday}>{t("bulletinCalendarToday")}</button>
      <button type="button" aria-label={t("bulletinCalendarPrevious")} onClick={() => onMove(-1)}>
        <ChevronLeft size={19} aria-hidden="true" />
      </button>
      <button type="button" aria-label={t("bulletinCalendarNext")} onClick={() => onMove(1)}>
        <ChevronRight size={19} aria-hidden="true" />
      </button>
    </div>
  </header>;
}

const dayOffsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };

export function CalendarMonthDates({ days, selected, events, onSelect }: {
  days: CalendarDay[];
  selected: string;
  events: ReadonlyMap<string, CalendarEventItem[]>;
  onSelect: (dateKey: string) => void;
}) {
  const { t, locale } = useLanguage();
  const grid = useRef<HTMLDivElement>(null);
  const keyboardTarget = useRef<string>(null);
  const weekdayFormat = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const fullDateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "full" });

  useLayoutEffect(() => {
    if (keyboardTarget.current === selected) {
      grid.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus();
      keyboardTarget.current = null;
    }
  }, [selected]);

  function onDateKeyDown(event: KeyboardEvent<HTMLButtonElement>, day: CalendarDay) {
    const offset = dayOffsets[event.key];
    if (offset === undefined || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    event.preventDefault();
    const next = new Date(day.date);
    next.setDate(next.getDate() + offset);
    const nextKey = calendarDateKey(next);
    keyboardTarget.current = nextKey;
    onSelect(nextKey);
  }

  return <>
    <div aria-hidden="true" className={styles.weekdays}>
      {days.slice(0, 7).map((day) => <span key={day.dateKey}>{weekdayFormat.format(day.date)}</span>)}
    </div>
    <div className={styles.dates} ref={grid} role="group" aria-label={t("bulletinCalendarDates")}>
      {days.map((day) => {
        if (!day.isCurrentMonth) return <span className={styles.outside} key={day.dateKey} aria-hidden="true">{day.day}</span>;
        const items = events.get(day.dateKey) ?? [];
        const kinds = new Set(items.map((item) => item.type));
        return <button
          type="button"
          className={styles.date}
          data-tab-swipe=""
          aria-pressed={day.dateKey === selected}
          aria-current={day.isToday ? "date" : undefined}
          aria-label={[t("calendarDateEvents").replace("{date}", fullDateFormat.format(day.date)).replace("{count}", String(items.length)), day.isToday ? t("bulletinCalendarToday") : ""].filter(Boolean).join(" · ")}
          tabIndex={day.dateKey === selected ? 0 : -1}
          key={day.dateKey}
          onClick={() => onSelect(day.dateKey)}
          onKeyDown={(event) => onDateKeyDown(event, day)}
        >
          <span className={styles.dateNumber}>{day.day}</span>
          {kinds.size > 0 && <span className={styles.markers} aria-hidden="true">
            {[...kinds].map((kind) => <span className={styles.marker} key={kind} data-kind={kind} />)}
          </span>}
        </button>;
      })}
    </div>
  </>;
}

type CalendarRowActions = (item: CalendarEventItem) => ReactNode;

function EventCopy({ item }: { item: CalendarEventItem }) {
  return <span className={styles.eventCopy}>
    <span className={styles.eventTitle}>{item.title}</span>
    {item.meta && <span className={styles.eventMeta}>{item.meta}</span>}
  </span>;
}

function CalendarEvents({ items, renderActions }: { items: CalendarEventItem[]; renderActions: CalendarRowActions }) {
  const { t } = useLanguage();

  return <ul className={styles.events}>
    {items.map((item) => {
      const details = item.description || item.bulletin || item.externalUrl || item.isPlanned || item.href;
      const marker = <span className={styles.eventMark} data-kind={item.type} aria-hidden="true" />;
      return <li key={item.id} className={styles.event}>
        {details ? <details className={styles.eventDetails}>
          <summary className={styles.eventHeading}>
            {marker}
            <EventCopy item={item} />
            <ChevronDown className={styles.disclosure} size={16} aria-hidden="true" />
          </summary>
          <div className={styles.eventBody}>
            {item.description && <p>{item.description}</p>}
            {item.isPlanned && <p>{t("calendarWorshipPlannedDetail")}</p>}
            {item.bulletin && <Link href="/bulletin">{t("calendarBulletinOpen")}<ArrowUpRight size={14} aria-hidden="true" /></Link>}
            {item.externalUrl && <a href={item.externalUrl} target="_blank" rel="noopener noreferrer">
              {t("bulletinCalendarLink")}<ArrowUpRight size={14} aria-hidden="true" />
            </a>}
            {item.href && <Link href={item.href}>{t("calendarOpenRecord")}<ArrowUpRight size={14} aria-hidden="true" /></Link>}
          </div>
        </details> : <div className={styles.eventHeading}>{marker}<EventCopy item={item} /></div>}
        <div style={{display:"flex",alignItems:"flex-start",gap:4}}>
          {item.type !== "birthday" && !item.isPlanned && <div className={styles.eventActions}><PageShare title={item.title}
            description={item.bulletin ? undefined : [t("shareTeamText"), t("shareInternalLink")].join(" ")}
            text={[item.title,item.dateKey,item.time].filter(Boolean).join("\n")}
            buildLink={origin => new URL(item.bulletin ? "/bulletin" : calendarDayPath(item.dateKey), origin).href} /></div>}
          {renderActions(item)}
        </div>
      </li>;
    })}
  </ul>;
}

export function CalendarDayAgenda({ dateKey, items, nextDate, onSelect, renderActions }: {
  dateKey: string;
  items: CalendarEventItem[];
  nextDate?: string;
  onSelect: (dateKey: string) => void;
  renderActions: CalendarRowActions;
}) {
  const { t, locale } = useLanguage();
  const heading = useRef<HTMLHeadingElement>(null);
  const moveFocus = useRef(false);

  useLayoutEffect(() => {
    if (moveFocus.current) {
      heading.current?.focus();
      moveFocus.current = false;
    } else if (history.state?.calendarAgendaDate === dateKey && !history.state.newavelyView) {
      heading.current?.focus({ preventScroll: true });
      heading.current?.scrollIntoView({ block: "start", behavior: "instant" });
    }
  }, [dateKey]);

  return <section className={styles.dayAgenda} aria-labelledby="calendar-selected-date">
    <h3 ref={heading} tabIndex={-1} id="calendar-selected-date" aria-live="polite">
      <time dateTime={dateKey}>
        {formatDate(dateKey, locale, { month: "long", day: "numeric" })}
        <span>{formatDate(dateKey, locale, { weekday: "long" })}</span>
      </time>
    </h3>
    {items.length ? <CalendarEvents items={items} renderActions={renderActions} key={dateKey} /> : <>
      <p className={styles.empty}>{t("bulletinCalendarEmpty")}</p>
      {nextDate && <button className={styles.nextEvent} type="button" onClick={() => { moveFocus.current = true; onSelect(nextDate); }}>
        <ArrowDownRight size={17} aria-hidden="true" />
        {t("calendarNextEvent").replace("{date}", formatDate(nextDate, locale, { month: "short", day: "numeric" }))}
      </button>}
    </>}
  </section>;
}

const summaryLabels: Record<CalendarEventItem["type"], MessageKey> = {
  worship: "calendarSundayWorship",
  custom: "calendarCombinedEvents",
  birthday: "calendarBirthdayKind",
};

export function CalendarMonthAgenda({ events, renderActions }: {
  events: ReadonlyMap<string, CalendarEventItem[]>;
  renderActions: CalendarRowActions;
}) {
  const { t, locale } = useLanguage();
  const weekdayFormat = new Intl.DateTimeFormat(locale, { weekday: "short" });
  const fullDateFormat = new Intl.DateTimeFormat(locale, { dateStyle: "full" });
  const openDateHint = useId();
  const counts = { worship: 0, custom: 0, birthday: 0 };
  for (const items of events.values()) for (const item of items) counts[item.type] += 1;

  useLayoutEffect(() => {
    const date = history.state?.calendarListDate;
    if (!date || !events.has(date)) return;
    const link = document.getElementById("calendar-agenda-" + date)?.querySelector("a");
    if (!link) return;
    // A directly loaded #calendar-list can reset focus after popstate while the
    // browser restores its fragment. Let it finish without stealing a user's next focus.
    const frame = requestAnimationFrame(() => {
      if (document.activeElement === document.body && link.isConnected && location.hash === "#calendar-list") {
        link.focus({ preventScroll: true });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [events]);

  return <div>
    <span hidden id={openDateHint}>{t("communityHomeOpenDate")}</span>
    <ul className={styles.monthCounts} aria-label={t("calendarMonthSummary")}>
      {(Object.keys(counts) as Array<keyof typeof counts>).map((kind) => <li key={kind}>
        <span className={styles.marker} data-kind={kind} aria-hidden="true" />
        {t(summaryLabels[kind])} <strong>{counts[kind]}</strong>
      </li>)}
    </ul>
    {events.size ? [...events].map(([dateKey, items]) => {
      const date = calendarDate(dateKey);
      return <div className={styles.agendaDay} key={dateKey}>
        <h3 id={"calendar-agenda-" + dateKey}>
          <a className={styles.dayLink} href={calendarDayPath(dateKey)} onClick={event => openAgendaDay(event, dateKey)}
            aria-describedby={openDateHint}>
            <time dateTime={dateKey}>
              <span className="visually-hidden">{fullDateFormat.format(date)}</span>
              <strong aria-hidden="true">{date.getDate()}</strong>
              <span aria-hidden="true">{weekdayFormat.format(date)}</span>
            </time>
          </a>
        </h3>
        <CalendarEvents items={items} renderActions={renderActions} />
      </div>;
    }) : <p className={styles.empty}>{t("calendarMonthEmpty")}</p>}
  </div>;
}
