"use client";

import Link from "next/link";
import { useEffect, useRef } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { calendarDays, calendarMonth, sundayWorshipTime } from "@/lib/bulletin-calendar";
import { formatClockTime } from "@/lib/clock-time";
import type { HomeEvent } from "@/lib/community-home";
import { usePageChoice } from "@/lib/page-return";
import { useLanguage } from "./language-provider";
import styles from "./home-calendar.module.css";

// Track the day before reflow. On rotation, earlier widgets can change height
// enough to push the entire calendar outside the viewport.
function useSelectedDayOnRotation(selected: string) {
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    const button = ref.current;
    if (!button) return;
    const isVisible = () => {
      const rect = button.getBoundingClientRect();
      const center = rect.top + rect.height / 2;
      return center > 0 && center < window.innerHeight;
    };
    let visible = isVisible();
    let width = window.innerWidth;
    let landscape = width > window.innerHeight;
    let frame = 0;
    let finalCheck = 0;
    const track = () => {
      // WebKit can report the new layout before it delivers the resize event.
      if (window.innerWidth !== width && (window.innerWidth > window.innerHeight) !== landscape) return;
      visible = isVisible();
    };
    // Scroll can precede the observer notification by several frames. Keep the
    // observer for layout changes that do not involve scrolling.
    const observer = new IntersectionObserver(track, { threshold: 0.5 });
    observer.observe(button);
    window.addEventListener("scroll", track, { passive: true });

    const cancel = () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(finalCheck);
    };
    const resize = () => {
      const next = window.innerWidth > window.innerHeight;
      const rotated = next !== landscape && width !== window.innerWidth;
      landscape = next;
      width = window.innerWidth;
      if (!rotated) return;
      // Ignore intermediate frames, including a second turn before the next sample.
      cancel();
      observer.disconnect();
      // A jump to the top (e.g. via the status bar) may have no input event.
      const interrupted = () => document.hidden || document.querySelector("dialog[open]") ||
        (window.scrollY <= 0 && !isVisible());
      if (!visible || interrupted()) {
        observer.observe(button);
        return;
      }
      frame = requestAnimationFrame(() => {
        frame = requestAnimationFrame(() => {
          // The user can leave the calendar between resize and the next paint.
          if (interrupted()) {
            observer.observe(button);
            return;
          }
          const centerDay = () => button.scrollIntoView({ block: "center", inline: "nearest", behavior: "instant" });
          centerDay();
          const centered = window.scrollY;
          observer.observe(button);
          // Browser scroll anchoring and the widgets above can settle after the rotation.
          finalCheck = window.setTimeout(() => {
            if (interrupted() || (window.scrollY !== centered && !isVisible())) return;
            const bounds = button.getBoundingClientRect();
            const x = bounds.left + bounds.width / 2;
            if (![bounds.top + 2, bounds.bottom - 2].every(y => button.contains(document.elementFromPoint(x, y)))) {
              centerDay();
            }
          }, 250);
        });
      });
    };
    const stopCorrection = () => {
      cancel();
      observer.observe(button);
    };
    const inputs = ["pointerdown", "touchstart", "wheel", "keydown"];
    for (const event of inputs) window.addEventListener(event, stopCorrection, { passive: true });
    window.addEventListener("resize", resize);
    return () => {
      observer.disconnect();
      cancel();
      for (const event of inputs) window.removeEventListener(event, stopCorrection);
      window.removeEventListener("resize", resize);
      window.removeEventListener("scroll", track);
    };
  }, [selected]);
  return ref;
}

export function HomeCalendar({ today, events, partial }: {
  today: string; events: HomeEvent[] | null; partial?: boolean;
}) {
  const { locale, t } = useLanguage();
  const [selected, select] = usePageChoice("home-calendar-day", today);
  const selectedDay = useSelectedDayOnRotation(selected);
  const month = calendarMonth(selected);
  const days = calendarDays(month).filter(day => day.slice(0, 7) === month.slice(0, 7));
  const dates = new Set(events?.map(event => event.date));
  const korean = locale === "ko";
  const date = (value: string) => new Date(value + "T12:00:00Z");
  const format = (options: Intl.DateTimeFormatOptions) =>
    new Intl.DateTimeFormat(korean ? "ko-KR" : "en-US", { ...options, timeZone: "UTC" });
  const full = format({ dateStyle: "full" });
  const weekday = format({ weekday: "short", month: "short", day: "numeric" });
  const start = date(today).getTime();
  const inPreview = (day: string) => day >= today && date(day).getTime() - start < 30 * 86400000;
  const preview = inPreview(selected);
  const sundays = days.filter(day => inPreview(day) && date(day).getUTCDay() === 0);
  const items = (events ?? []).filter(event => event.date === selected).map(event => ({
    id: event.id,
    title: event.title[locale],
    time: event.isSundayWorship ? event.time || sundayWorshipTime : event.time,
    allDay: !event.isSundayWorship && event.allDay,
    place: event.location?.[locale],
  }));
  if (events) {
    for (const day of sundays) dates.add(day);
    if (sundays.includes(selected) && !events.some(event => event.date === selected && event.isSundayWorship)) {
      const title = t("calendarSundayWorship");
      items.push({ id: "planned-" + selected, title, time: sundayWorshipTime, allDay: false, place: undefined });
      const order = (event: typeof items[number]) => event.allDay ? "00:00" : event.time || "99:99";
      items.sort((a, b) => order(a).localeCompare(order(b)));
    }
  }
  const href = "/calendar?date=" + selected + "#calendar-selected-date";

  return <section className={styles.card} aria-labelledby="home-calendar-title">
    <div className={styles.bar}>
      <h2 id="home-calendar-title"><CalendarDays size={19} aria-hidden />{t("calendar")}</h2>
      <Link href={href} prefetch={false}>{t("communityHomeAllEvents")}<ChevronRight size={16} aria-hidden /></Link>
    </div>
    <div className={styles.layout}>
      <div>
        <div className={styles.controls}>
          <button type="button" aria-label={t("bulletinCalendarPrevious")} onClick={() => select(calendarMonth(month, -1))}><ChevronLeft size={18} /></button>
          <strong aria-live="polite">{format({ year: "numeric", month: "long" }).format(date(month))}</strong>
          <button type="button" aria-label={t("bulletinCalendarNext")} onClick={() => select(calendarMonth(month, 1))}><ChevronRight size={18} /></button>
          <button type="button" className={styles.today} onClick={() => select(today)}>{t("bulletinCalendarToday")}</button>
        </div>
        <div className={styles.days} role="group" aria-label={t("bulletinCalendarDates")}>
          {(korean ? [..."일월화수목금토"] : ["Su","Mo","Tu","We","Th","Fr","Sa"]).map(day =>
            <span aria-hidden key={day}>{day}</span>)}
          {days.map((day, index) => <button key={day} type="button" ref={selected === day ? selectedDay : undefined}
            style={index === 0 ? { gridColumnStart: date(month).getUTCDay() + 1 } : undefined}
            aria-label={full.format(date(day)) + (dates.has(day) ? " · " + t("bulletinCalendarEvents") : "")}
            aria-pressed={selected === day} aria-current={day === today ? "date" : undefined}
            data-event={dates.has(day) || undefined} onClick={() => select(day)}>
            {Number(day.slice(-2))}
          </button>)}
        </div>
      </div>
      <div className={styles.detail} aria-live="polite">
        <strong><time dateTime={selected}>{weekday.format(date(selected))}</time></strong>
        {items.map(event => <div className={styles.event} key={event.id}>
          <span>{event.title}</span>
          <small>{[event.allDay ? t("sermonAllDay") : formatClockTime(event.time, locale), event.place].filter(Boolean).join(" · ")}</small>
        </div>)}
        {preview && !partial && !items.length && events && <p>{t("bulletinCalendarEmpty")}</p>}
        {(!preview || partial || !events) && <Link href={href} prefetch={false}>{t("communityHomeOpenDate")}<ChevronRight size={16} aria-hidden /></Link>}
        <small>{korean ? "• 오늘부터 30일간의 일정 미리보기" : "• Event preview for the next 30 days"}</small>
      </div>
    </div>
  </section>;
}
