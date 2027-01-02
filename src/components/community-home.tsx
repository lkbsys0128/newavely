"use client";

import { usePageDisclosure } from "@/lib/page-return";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { SeasonalGreeting } from "@/components/seasonal-greeting";
import { YearEndBanner } from "@/components/year-end-banner";
import { HomeCalendar } from "./home-calendar";
import { UpcomingEventLink } from "./upcoming-event-link";
import { useSyncExternalStore, type ReactNode } from "react";
import { useHomeDayRefresh } from "@/components/use-home-day-refresh";
import { ArrowUpRight, BookOpen, CalendarDays, ChevronDown, ChevronRight, ClipboardCheck, HandHeart, LayoutDashboard, Link2, ListChecks, Network, UserRoundPlus, UsersRound, type LucideIcon } from "lucide-react";
import { DashboardBirthdays, type DashboardBirthdayList } from "@/components/dashboard-birthdays";
import { MinistryWidgets, useHomeWidgets, WidgetSettings } from "@/components/home-widgets";
import { useLanguage } from "@/components/language-provider";
import { MemberStatusBoard } from "@/components/member-status-board";
import { HomeScreenInstallGuide } from "@/components/member-space/navigation";
import { HomeRecommendation } from "./home-recommendation";
import { DailyPostcard } from "./postcards/daily-postcard";
import { homeRecommendation, type RecommendationSource } from "@/lib/home-recommendation";
import { dailyPostcard, type PostcardProgress } from "@/lib/daily-postcard";
import { WeeklyWave } from "./weekly-wave";
import art from "./bulletin-art.module.css";
import { WaveLine } from "@/components/wave-line";
import type { HomeAnnouncement, HomeBulletin, HomeEvent } from "@/lib/community-home";
import type { MemberStatusMessage } from "@/lib/types";
import type { HomeShortcut } from "@/lib/navigation";
import type { HomeWidgets } from "@/lib/supabase/home-widgets";
import styles from "./community-home.module.css";

const shortcutIcons: Record<HomeShortcut["destination"], LucideIcon> = {
  "/worship": ListChecks, "/operations/overview": LayoutDashboard, "/attendance": ClipboardCheck,
  "/groups": Network, "/members": UsersRound, "/new-family": UserRoundPlus, "/pastoral": HandHeart,
  "/sermons": BookOpen, "/prayer": HandHeart, "/calendar": CalendarDays, "/community": UsersRound, "/links": Link2,
};

// Follow the same Seattle clock as the artwork, even when decorations are off.
function subscribeToSeattleDate(onChange: () => void) {
  const observer = new MutationObserver(onChange);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-seattle-date"] });
  return () => observer.disconnect();
}

export function CommunityHome({
  today: initialDate, edition, editionState, recommendationSource, events, calendarPartial, announcements, notes, birthdays, showCommunity, roomEnabled, widgets, prayerReader, challengeActor, challengeProgress, challengeDemo, bulletinHref = "/bulletin", previewContext, yearEndPhotoEnabled = false,
}: {
  widgets: HomeWidgets;
  previewContext?: ReactNode;
  yearEndPhotoEnabled?: boolean;
  prayerReader?: ReactNode;
  challengeActor?: import("@/lib/member-space").Actor;
  challengeDemo?: boolean;
  challengeProgress?: PostcardProgress;
  recommendationSource?: RecommendationSource | null;
  bulletinHref?: string;
  today: string;
  edition: Pick<HomeBulletin, "date" | "title"> | null;
  editionState: "ready" | "empty" | "unavailable";
  events: HomeEvent[] | null;
  calendarPartial?: boolean;
  announcements: HomeAnnouncement[];
  notes: MemberStatusMessage[] | null;
  birthdays: DashboardBirthdayList | null;
  showCommunity: boolean;
  roomEnabled?: boolean;
}) {
  const { t, locale } = useLanguage();
  const [allEvents, setAllEvents] = usePageDisclosure("events", true);
  const agendaLabel = <><CalendarDays size={19} aria-hidden="true" />{t("communityHomeUpcoming")}</>;
  const settings = useHomeWidgets(widgets, showCommunity);
  const { visible, activeTeams, activeAttendance } = settings;
  const showAgenda = visible("agenda");
  const showBirthdays = visible("birthdays");
  const workShortcuts = widgets.workShortcuts;
  const shortcuts = visible("shortcuts") && workShortcuts.items.length > 0
    ? <nav className={styles.shortcuts} aria-label={t("navQuickLinks")}>
      {workShortcuts.items.map(({ destination, href, messageKey }) => {
        const Icon = shortcutIcons[destination];
        return <Link key={destination} href={href} prefetch={false}><Icon size={22} aria-hidden="true" />{t(messageKey)}</Link>;
      })}
    </nav> : null;
  const title = edition?.title[locale];
  const today = useSyncExternalStore(
    subscribeToSeattleDate,
    () => document.documentElement.dataset.seattleDate ?? initialDate,
    () => initialDate,
  );
  useHomeDayRefresh(initialDate, today);
  const showPostcard = visible("recommendation") && Boolean(dailyPostcard(today));
  const recommendation = showPostcard && today === initialDate && recommendationSource !== undefined
    ? homeRecommendation(today, recommendationSource, showCommunity)
    : null;
  const todayDate = new Date(`${today}T12:00:00Z`);
  const todayLabel = todayDate.toLocaleDateString(locale, { dateStyle: "full", timeZone: "UTC" });
  const todayWeekday = todayDate.toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" });
  const dateFormat = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    month: "short", day: "numeric", timeZone: "UTC",
  });
  const weekdayFormat = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    weekday: locale === "ko" ? "long" : "short", timeZone: "UTC",
  });
  const shortDate = (date: string) => dateFormat.format(new Date(`${date}T12:00:00Z`));

  return (
    <main className={`main-content ${styles.home}`} lang={locale} data-has-postcard={showPostcard || undefined}>
      {previewContext}
      <header className={styles.heading}>
        <SeasonalGreeting>
          <div className={styles.dateRow}>
            <h1>
              <time dateTime={today}>
                <span className="visually-hidden">{todayLabel}</span>
                <span aria-hidden="true" className={styles.numeric}>{today.slice(5).replace("-", ".")}</span>
                <span aria-hidden="true" className={styles.localized}>{shortDate(today)}</span>
                <span aria-hidden="true" className={styles.weekday}>{todayWeekday}</span>
              </time>
            </h1>
            <TitleHelp />
          </div>
        </SeasonalGreeting>
        <WidgetSettings {...settings} />
      </header>
      <YearEndBanner today={today} enabled={yearEndPhotoEnabled} />
      <div className={styles.overview}>
        <div className={styles.overviewPair} data-home-pair={showPostcard}>
          <div className={styles.editionColumn}>
            <Link className={`${styles.edition} ${art.cover} ${art.widget}`} data-month={edition?.date.slice(5, 7)} href={bulletinHref} prefetch={false}>
              {!edition && <WaveLine />}
              <span className={styles.editionMeta}>
                <BookOpen size={18} aria-hidden />
                {t("communityHomeEdition")}
                {edition && <> · <time dateTime={edition.date}>{shortDate(edition.date)}</time></>}
                <ArrowUpRight size={17} aria-hidden />
              </span>
              <h2 id="home-edition-title">{title || t(edition ? "homeBulletin" : editionState === "empty" ? "editionEmpty" : "editionUnavailable")}</h2>
              <small>{t(edition ? "communityHomeContents" : "communityHomeReadBulletin")}</small>
            </Link>
          </div>
          {showPostcard && <DailyPostcard today={today} actor={challengeActor} challengeDemo={challengeDemo} roomEnabled={roomEnabled}
            initialProgress={challengeActor && today === initialDate ? challengeProgress : undefined}
            prayerReader={showCommunity && today === initialDate ? prayerReader : undefined}>
            {recommendation && <HomeRecommendation item={recommendation} />}
          </DailyPostcard>}
        </div>

        {edition && announcements.length > 0 && <WeeklyWave day={edition.date} items={announcements} bulletinHref={bulletinHref} />}

        {workShortcuts.prioritized && shortcuts}

        <MinistryWidgets rotations={settings.activeRotations} teams={activeTeams} attendance={activeAttendance} />

        {visible("calendar", false) && <HomeCalendar key={today} today={today} events={events} partial={calendarPartial || initialDate !== today} />}

        {(showAgenda || showBirthdays) && <div className={styles.dates} data-pair={showAgenda && showBirthdays}>
          {showAgenda && <section className={styles.agenda} aria-labelledby="home-agenda-title">
            <h2 id="home-agenda-title" className={styles.sectionHeading}>
              {events && events.length > 1 ? <button type="button" className={styles.expandTitle}
                aria-controls="home-events" aria-expanded={allEvents} onClick={() => setAllEvents(open => !open)}>
                {agendaLabel}<ChevronDown size={16} aria-hidden />
              </button> : <span>{agendaLabel}</span>}
            </h2>
            {events?.length ? <ul className={styles.eventList} id="home-events" role="list">
              {events.slice(0, allEvents ? 3 : 1).map(event => {
                const date = new Date(`${event.date}T12:00:00Z`);
                return <li key={event.id}>
                  <UpcomingEventLink event={event} locale={locale}>
                    <time className={styles.eventDate} dateTime={event.date} aria-current={event.date === today ? "date" : undefined}>
                      <strong>{dateFormat.format(date)}</strong>
                      <span>{event.date === today ? t("bulletinCalendarToday") : weekdayFormat.format(date)}</span>
                    </time>
                  </UpcomingEventLink>
                </li>;
              })}
            </ul> : <p className={styles.empty}>{t(events ? "communityHomeNoEvents" : "communityHomeUnavailable")}</p>}
            <Link className={styles.fullSchedule} href="/calendar" prefetch={false}>
              {t("communityHomeAllEvents")}<ChevronRight size={16} aria-hidden="true" />
            </Link>
          </section>}

          {showBirthdays && <DashboardBirthdays data={birthdays} today={today} />}
        </div>}

        {!workShortcuts.prioritized && shortcuts}
      </div>


      {visible("notes") && notes?.length !== 0 && <div className={styles.notes}>
        <MemberStatusBoard messages={notes} recent readOnly />
      </div>}
      <HomeScreenInstallGuide />
    </main>
  );
}
