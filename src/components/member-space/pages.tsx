"use client";

import { useLanguage } from "../language-provider";
import { noteArchivePath, type Actor, type NoteHistoryKind, type Viewer } from "@/lib/member-space";
import Link from "next/link";
import { CalendarCheck, CircleUserRound, HandHeart, Heart, NotebookTabs, Users, UsersRound } from "lucide-react";
import { CollectionHeading } from "../collection-heading";
import { WaveLine } from "../wave-line";
import { Gate, Heading, Row } from "./common";
import { Archive } from "./notes";
import { PrayerAttendance } from "./prayer-attendance";
import { SharedPrayerPage } from "./prayer-history";
import { Gatherings, SundayWorship } from "./gatherings";
import { Visits } from "./visits";

const records = [
  ["/space/prayers", "mxPrayers", HandHeart, "rose"],
  ["/space/attendance", "mxRecordAttendance", CalendarCheck, "mint"],
  ["/community?kind=group", "mxMyGroup", UsersRound, "blue"],
  ["/profile", "profile", CircleUserRound, "iris"],
] as const;

export function SpacePage({
  viewer,
  view = "",
  kind,
  session,
  prayer,
  attendance,
  noteKind,
}: {
  viewer: Viewer;
  view?: string;
  kind?: string;
  session?: string;
  prayer?: string;
  attendance?: string;
  noteKind?: NoteHistoryKind;
}) {
  const { locale, t } = useLanguage();
  const communityHub = view === "community" && !session && !prayer && !attendance && (!kind || kind === "worship");
  const path =
    view === "community"
      ? "/community" + (attendance ? "?attendance=" + attendance : session ? "?session=" + session : prayer ? "?prayer=" + prayer : kind ? "?kind=" + kind : "")
      : view === "notes" ? noteArchivePath(noteKind) : "/space" + (view ? "/" + view : "");
  return (
    <main className="main-content mx" lang={locale}>
      {typeof viewer === "string" && (communityHub ? (
        <h1 className="mx-community-title">{t("homeAccount")}</h1>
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
            <CommunityHub key={kind || "overview"} actor={actor} initialWorshipOpen={kind === "worship"} />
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
                {records.map(([href, label, Icon, tone]) => (
                  <Link key={href} href={href} data-tone={tone} prefetch={false}>
                    <Icon size={23} aria-hidden />
                    <strong>{t(label)}</strong>
                  </Link>
                ))}
              </nav>
            </Archive>
          )
        }
      </Gate>
    </main>
  );
}

function CommunityHub({ actor, initialWorshipOpen }: { actor: Actor; initialWorshipOpen: boolean }) {
  const { t } = useLanguage();
  return (
    <>
      <h1 className="mx-community-title">{t("homeAccount")}</h1>
      <SundayWorship actor={actor} initiallyExpanded={initialWorshipOpen} />
      <Row href="/community?kind=group" icon={Users} title={t("mxMyGroup")} />
      <Row href="/community?kind=prayer" icon={Heart} title={t("mxPrayer")} />
    </>
  );
}
