"use client";

import { useLanguage } from "../language-provider";
import { noteArchivePath, type Actor, type NoteHistoryKind, type Viewer } from "@/lib/member-space";
import Link from "next/link";
import { CalendarCheck, CalendarDays, CalendarSync, CircleUserRound, HandHeart, Link2, NotebookTabs, UsersRound } from "lucide-react";
import type { HomeEvent } from "@/lib/community-home";
import { formatClockTime } from "@/lib/clock-time";
import { CollectionHeading } from "../collection-heading";
import { WaveLine } from "../wave-line";
import { Gate, Heading } from "./common";
import { GroupPrayerMoment } from "./group-prayer-moment";
import { Archive } from "./notes";
import { PrayerAttendance } from "./prayer-attendance";
import { SharedPrayerPage } from "./prayer-history";
import { Gatherings, SundayWorship } from "./gatherings";
import { Rotations } from "./rotations";
import { Visits } from "./visits";

const records = [
  ["/space/prayers", "mxPrayers", HandHeart, "rose"],
  ["/space/attendance", "mxRecordAttendance", CalendarCheck, "mint"],
  ["/community?kind=group", "mxMyGroup", UsersRound, "blue"],
  ["/profile", "profile", CircleUserRound, "iris"],
] as const;

const communityLinks = [
  ["/community?kind=group", "mxMyGroup", UsersRound, "blue"],
  ["/community?kind=prayer", "mxPrayer", HandHeart, "rose"],
  ["/calendar", "mxCalendar", CalendarDays, "mint"],
  ["/links", "homeLinks", Link2, "iris"],
] as const;

type Overview = { today: string; worshipTime?: string; events: HomeEvent[] | null };

function Tiles({ items }: { items: readonly (typeof records[number] | typeof communityLinks[number])[] }) {
  const { t } = useLanguage();
  return items.map(([href, label, Icon, tone]) => (
    <Link key={href} href={href} data-tone={tone} prefetch={false}>
      <Icon size={23} aria-hidden />
      <strong>{t(label)}</strong>
    </Link>
  ));
}

export function SpacePage({
  viewer,
  view = "",
  kind,
  session,
  prayer,
  attendance,
  noteKind,
  overview,
}: {
  viewer: Viewer;
  view?: string;
  kind?: string;
  session?: string;
  prayer?: string;
  attendance?: string;
  noteKind?: NoteHistoryKind;
  overview?: Overview;
}) {
  const { locale, t } = useLanguage();
  const communityHub = view === "community" && !session && !prayer && !attendance && (!kind || kind === "worship");
  const path =
    view === "community"
      ? "/community" + (attendance ? "?attendance=" + attendance : session ? "?session=" + session : prayer ? "?prayer=" + prayer : kind ? "?kind=" + kind : "")
      : view === "rotations" && kind ? "/space/rotations?kind=" + kind
      : view === "notes" ? noteArchivePath(noteKind) : "/space" + (view ? "/" + view : "");
  return (
    <main className="main-content mx" lang={locale}>
      {typeof viewer === "string" && (communityHub ? (
        <CollectionHeading community title={t("homeAccount")} />
      ) : (
        <Heading
          eyebrow={view === "community" ? "COMMUNITY" : "MY SPACE"}
          title={t(view === "community" ? "mxGather" : "mxStart")}
          subtitle={t(view === "community" ? "mxGatherSub" : "mxIntro")}
        />
      ))}
      <Gate viewer={viewer} path={path}>
        {(actor) =>
          attendance ? (
            <PrayerAttendance key={attendance} actor={actor} prayer={attendance} />
          ) : view === "notes" ? (
            <Archive key={noteKind} actor={actor} initialKind={noteKind} />
          ) : view === "attendance" ? (
            <Visits actor={actor} />
          ) : communityHub ? (
            <CommunityHub key={kind || "overview"} actor={actor} initialWorshipOpen={kind === "worship"} overview={overview} />
          ) : view === "rotations" ? (
            <Rotations key={kind} initial={kind} />
          ) : view === "prayers" ? (
            <SharedPrayerPage actor={actor} />
          ) : view === "community" ? (
            <Gatherings key={path} actor={actor} kind={prayer ? "prayer" : kind} prayer={prayer}
              session={session} />
          ) : (
            <Archive actor={actor} recent>
              <CollectionHeading title={t("mxRecords")} />
              <nav className="mx-record-links" aria-label={t("mxRecords")}>
                <Link className="mx-record-lead" href={noteArchivePath()} prefetch={false}>
                  <NotebookTabs size={24} aria-hidden />
                  <strong>{t("mxAllNotes")}</strong>
                  <small>{t("mxNotesSub")}</small>
                  <WaveLine />
                </Link>
                <Tiles items={records} />
                <Link href="/space/rotations" prefetch={false} data-tone="mint" style={{gridColumn:"1 / -1"}}>
                  <CalendarSync size={23} aria-hidden /><strong>{t("mxRotations")}</strong>
                  <small>{t("prayerRotation")} · {t("qtRotation")}</small>
                </Link>
              </nav>
            </Archive>
          )
        }
      </Gate>
    </main>
  );
}

function CommunityHub({ actor, initialWorshipOpen, overview }: { actor: Actor; initialWorshipOpen: boolean; overview?: Overview }) {
  const { t, locale } = useLanguage();
  const { today, worshipTime, events } = overview ?? {};
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  const service = today ? [
    new Date(today + "T12:00:00Z").toLocaleDateString(locale, { month: "short", day: "numeric", weekday: "short", timeZone: "UTC" }),
    formatClockTime(worshipTime, locale),
  ].filter(Boolean).join(" · ") : undefined;
  return (
    <>
      <CollectionHeading community title={t("homeAccount")} />
      <SundayWorship actor={actor} initiallyExpanded={initialWorshipOpen} service={service} />
      <nav className="mx-record-links" aria-label={t("homeAccount")}>
        <Tiles items={communityLinks.slice(0, 2)} />
      </nav>
      <GroupPrayerMoment actor={actor} />
      <section className="mx-agenda" aria-labelledby="community-agenda">
        <h2 id="community-agenda" className="mx-recent-title">{t("communityHomeUpcoming")}</h2>
        {events?.length ? <ul role="list">{events.slice(0, 3).map(event => {
          const [Icon, tone] = /기도회|prayer/i.test(event.title.ko) ? [HandHeart, "rose"]
            : /순모임|small group/i.test(event.title.ko) ? [UsersRound, "blue"] : [CalendarDays, "mint"];
          const detail = [event.allDay ? t("sermonAllDay") : formatClockTime(event.time, locale), event.location?.[locale]].filter(Boolean).join(" · ");
          return <li key={event.id} data-tone={tone}>
            <time dateTime={event.date}>{event.date.slice(5).replace("-", ".")} <span>{weekday.format(new Date(event.date + "T12:00:00Z"))}</span></time>
            <div><strong>{event.title[locale]}</strong>{detail && <small>{detail}</small>}</div>
            <Icon size={18} aria-hidden />
          </li>;
        })}</ul> : <p>{t(events ? "communityHomeNoEvents" : "communityHomeUnavailable")}</p>}
      </section>
      <nav className="mx-record-links p2-community-resources" aria-label={t("homeLinks")}>
        <Tiles items={communityLinks.slice(2)} />
      </nav>
    </>
  );
}
