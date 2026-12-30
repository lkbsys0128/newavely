"use client";

import Link from "next/link";
import { NewYearGreeting } from "@/components/new-year-greeting";
import { formatClockTime } from "@/lib/clock-time";
import { useState, useSyncExternalStore } from "react";
import { useHomeDayRefresh } from "@/components/use-home-day-refresh";
import { BookOpen, CalendarDays, ChevronDown, ChevronRight, HandHeart, Link2, Megaphone, UsersRound } from "lucide-react";
import { DashboardBirthdays, type DashboardBirthdayList } from "@/components/dashboard-birthdays";
import { MinistryWidgets, useHomeWidgets, WidgetSettings } from "@/components/home-widgets";
import { useLanguage } from "@/components/language-provider";
import { MemberStatusBoard } from "@/components/member-status-board";
import { HomeScreenInstallGuide } from "@/components/member-space/navigation";
import { WaveLine } from "@/components/wave-line";
import type { HomeAnnouncement, HomeBulletin, HomeEvent } from "@/lib/community-home";
import type { MemberStatusMessage } from "@/lib/types";
import type { HomeWidgets } from "@/lib/supabase/home-widgets";
import styles from "./community-home.module.css";

// Follow the same Seattle clock as the artwork, even when decorations are off.
function subscribeToSeattleDate(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-seattle-date"] });
  return () => observer.disconnect();
}

export function CommunityHome({
  today: initialDate, edition, editionState, events, announcements, notes, birthdays, showCommunity, widgets,
}: {
  widgets: HomeWidgets;
  today: string;
  edition: Pick<HomeBulletin, "date" | "title"> | null;
  editionState: "ready" | "empty" | "unavailable";
  events: HomeEvent[] | null;
  announcements: HomeAnnouncement[];
  notes: MemberStatusMessage[] | null;
  birthdays: DashboardBirthdayList | null;
  showCommunity: boolean;
}) {
  const { t, locale } = useLanguage();
  const [allEvents, setAllEvents] = useState(false);
  const canExpandEvents = events && events.length > 1;
  const eventToggle = {
    "aria-controls": "home-events",
    "aria-expanded": allEvents,
    onClick: () => setAllEvents(open => !open),
  };
  const agendaLabel = <><CalendarDays size={19} aria-hidden="true" />{t("communityHomeUpcoming")}</>;
  const settings = useHomeWidgets(widgets);
  const { visible, activeTeams } = settings;
  const title = edition?.title[locale];
  const today = useSyncExternalStore(
    subscribeToSeattleDate,
    () => document.documentElement.dataset.seattleDate ?? initialDate,
    () => initialDate,
  );
  useHomeDayRefresh(initialDate, today);
  const todayDate = new Date(`${today}T12:00:00Z`);
  const todayLabel = todayDate.toLocaleDateString(locale, { dateStyle: "full", timeZone: "UTC" });
  const todayWeekday = todayDate.toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" });
  const dateFormat = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    month: "short", day: "numeric", timeZone: "UTC",
  });
  const weekdayFormat = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    weekday: "short", timeZone: "UTC",
  });
  const shortDate = (date: string) => dateFormat.format(new Date(`${date}T12:00:00Z`));

  return (
    <main className={`main-content ${styles.home}`} lang={locale}>
      <header className={styles.heading}>
        <NewYearGreeting>
          <h1>
            <time dateTime={today} aria-label={todayLabel}>
              <span className={styles.numeric}>{today.slice(5).replace("-", ".")}</span>
              <span className={styles.localized}>{shortDate(today)}</span>
              <span className={styles.weekday}>{todayWeekday}</span>
            </time>
          </h1>
        </NewYearGreeting>
        <WidgetSettings {...settings} />
      </header>
      <div className={styles.spotlight}>
        <Link className={styles.edition} href="/bulletin" prefetch={false}>
          <WaveLine />
          <span className={styles.editionMeta}>
            <BookOpen size={19} aria-hidden />
            {t("communityHomeEdition")}
            {edition && <> · <time dateTime={edition.date}>{shortDate(edition.date)}</time></>}
          </span>
          <h2 id="home-edition-title">{title || t(edition ? "homeBulletin" : editionState === "empty" ? "editionEmpty" : "editionUnavailable")}</h2>
          <small>{t(edition ? "communityHomeContents" : "communityHomeReadBulletin")}</small>
        </Link>
        {announcements.length > 0 && <section className={styles.announcements} aria-label={t("communityHomeAnnouncements")}>
          <ul role="list">
            {announcements.map(item => <li key={item.id}>
              <Link href="/bulletin#news" prefetch={false}>
                <Megaphone size={18} aria-hidden />
                <strong>{item.title[locale]}</strong>
                {item.deadline && item.status !== "important" && <time dateTime={item.deadline}>
                  {item.status === "today" ? t("bulletinDueToday") : t("communityHomeDue").replace("{date}", shortDate(item.deadline))}
                </time>}
              </Link>
            </li>)}
          </ul>
        </section>}
        <HomeScreenInstallGuide />
      </div>

      {visible("agenda") && <section className={styles.agenda} aria-labelledby="home-agenda-title">
        <h2 id="home-agenda-title" className={styles.sectionHeading}>
          <span>{agendaLabel}</span>
          {canExpandEvents && <button type="button" className={styles.expandTitle} {...eventToggle}>
            {agendaLabel}<ChevronDown size={16} aria-hidden />
          </button>}
        </h2>
        {events?.length ? <ul className={styles.eventList} id="home-events" data-expanded={allEvents} role="list">
          {events.map(event => {
            const date = new Date(`${event.date}T12:00:00Z`);
            return <li key={event.id}>
              <time className={styles.eventDate} dateTime={event.date}>
                <strong>{dateFormat.format(date)}</strong>
                <span>{weekdayFormat.format(date)}</span>
              </time>
              <div className={styles.eventText}>
                <strong>{event.title[locale]}</strong>
                {event.time || event.allDay ? <small>{event.allDay ? t("sermonAllDay") : formatClockTime(event.time, locale)}</small> : null}
              </div>
            </li>;
          })}
        </ul> : <p className={styles.empty}>{t(events ? "communityHomeNoEvents" : "communityHomeUnavailable")}</p>}
        {canExpandEvents && <button type="button" className={styles.agendaExpand} {...eventToggle}>
          {t(allEvents ? "uiShowFewerEvents" : "uiShowMoreEvents")}<ChevronDown size={16} aria-hidden="true" />
        </button>}
        <Link className={styles.fullSchedule} href="/calendar" prefetch={false}>
          {t("communityHomeAllEvents")}<ChevronRight size={16} aria-hidden="true" />
        </Link>
      </section>}

      <MinistryWidgets teams={activeTeams} />
      {visible("birthdays") && <div className={styles.birthdays}><DashboardBirthdays data={birthdays} compactOnMobile /></div>}

      {visible("shortcuts") && <nav className={styles.shortcuts} aria-label={t("navQuickLinks")}>
        <Link href="/prayer" prefetch={false}><HandHeart size={19} aria-hidden="true" />{t("prayer")}<ChevronRight size={17} aria-hidden="true" /></Link>
        {showCommunity ? <Link href="/community" prefetch={false}><UsersRound size={19} aria-hidden="true" />{t("mxCommunity")}<ChevronRight size={17} aria-hidden="true" /></Link> : null}
        <Link href="/links" prefetch={false}><Link2 size={19} aria-hidden="true" />{t("mxLinks")}<ChevronRight size={17} aria-hidden="true" /></Link>
      </nav>}

      {visible("notes") && <div className={styles.notes}>
        <MemberStatusBoard messages={notes} recent readOnly />
      </div>}
    </main>
  );
}
