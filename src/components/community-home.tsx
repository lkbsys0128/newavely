"use client";

import Link from "next/link";
import { ArrowRight, Bell, BookOpen, CalendarDays, ChevronRight, HandHeart, Link2, UsersRound } from "lucide-react";
import { DashboardBirthdays, type DashboardBirthdayList } from "@/components/dashboard-birthdays";
import { useLanguage } from "@/components/language-provider";
import { MemberStatusBoard } from "@/components/member-status-board";
import { WaveLine } from "@/components/wave-line";
import { EditionDate } from "@/components/weekly-edition";
import type { HomeAnnouncement, HomeBulletin, HomeEvent } from "@/lib/community-home";
import type { MemberStatusMessage } from "@/lib/types";
import styles from "./community-home.module.css";

export function CommunityHome({
  today, edition, editionState, events, announcements, notes, birthdays, showCommunity,
}: {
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
  const title = edition?.title[locale];
  const dateFormat = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    month: "short", day: "numeric", timeZone: "UTC",
  });
  const weekdayFormat = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    weekday: "short", timeZone: "UTC",
  });

  return (
    <main className={`main-content ${styles.home}`} lang={locale}>
      <header className={styles.heading}>
        <h1>{t("communityHomeTitle")}</h1>
        <EditionDate date={today} inline />
      </header>
      <div className={styles.top}>
        <section className={styles.edition} aria-labelledby="home-edition-title">
          <div className={styles.editionWave}><WaveLine /></div>
          <div className={styles.editionMeta}>
            <span><BookOpen size={17} aria-hidden="true" />{t("editionLatest")}</span>
            {edition ? <EditionDate date={edition.date} inline /> : null}
          </div>
          <h2 id="home-edition-title">{title || t(edition ? "homeBulletin" : editionState === "empty" ? "editionEmpty" : "editionUnavailable")}</h2>
          <Link className={styles.editionLink} href="/bulletin" prefetch={false}>
            {t("communityHomeReadBulletin")}<ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>

        <section className={styles.agenda} aria-labelledby="home-agenda-title">
          <div className={styles.sectionHeading}>
            <h2 id="home-agenda-title"><CalendarDays size={19} aria-hidden="true" />{t("communityHomeUpcoming")}</h2>
            <Link href="/calendar" prefetch={false}>{t("communityHomeAllEvents")}<ChevronRight size={16} aria-hidden="true" /></Link>
          </div>
          {events?.length ? <ul className={styles.eventList} role="list">
            {events.map(event => {
              const date = new Date(`${event.date}T12:00:00Z`);
              return <li key={event.id}>
                <time className={styles.eventDate} dateTime={event.date}>
                  <strong>{dateFormat.format(date)}</strong>
                  <span>{weekdayFormat.format(date)}</span>
                </time>
                <div className={styles.eventText}>
                  <strong>{event.title[locale]}</strong>
                  {event.time || event.allDay ? <small>{event.time || t("sermonAllDay")}</small> : null}
                </div>
              </li>;
            })}
          </ul> : <p className={styles.empty}>{t(events ? "communityHomeNoEvents" : "communityHomeUnavailable")}</p>}
        </section>
      </div>

      <nav className={styles.shortcuts} aria-label={t("homeResources")}>
        <Link href="/prayer" prefetch={false}><HandHeart size={19} aria-hidden="true" />{t("prayer")}<ChevronRight size={17} aria-hidden="true" /></Link>
        {showCommunity ? <Link href="/community" prefetch={false}><UsersRound size={19} aria-hidden="true" />{t("mxCommunity")}<ChevronRight size={17} aria-hidden="true" /></Link> : null}
        <Link href="/links" prefetch={false}><Link2 size={19} aria-hidden="true" />{t("mxLinks")}<ChevronRight size={17} aria-hidden="true" /></Link>
      </nav>

      <div className={styles.lower}>
        <div className={styles.community}>
          {announcements.length ? <section className={styles.announcements} aria-labelledby="home-announcements-title">
            <div className={styles.sectionHeading}>
              <h2 id="home-announcements-title"><Bell size={19} aria-hidden="true" />{t("communityHomeAnnouncements")}</h2>
              <Link href="/bulletin#news" prefetch={false}>{t("communityHomeAllAnnouncements")}<ChevronRight size={16} aria-hidden="true" /></Link>
            </div>
            <ul role="list">
              {announcements.map(item => <li key={item.id}>
                <strong>{item.title[locale]}</strong>
                {item.deadline && item.status !== "important"
                  ? <span>{t(item.status === "today" ? "bulletinDueToday" : "bulletinDeadlineDate")} <EditionDate date={item.deadline} inline /></span>
                  : null}
              </li>)}
            </ul>
          </section> : null}
          <div className={styles.notes}>
            <MemberStatusBoard messages={notes} recent readOnly />
          </div>
        </div>
        <div className={styles.birthdays}><DashboardBirthdays data={birthdays} /></div>
      </div>
    </main>
  );
}
