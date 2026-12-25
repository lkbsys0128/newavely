"use client";

import { useLanguage } from "../language-provider";
import type { Actor, NoteHistoryKind, Viewer } from "@/lib/member-space";
import { CalendarCheck, Heart, NotebookText, Settings, Users } from "lucide-react";
import { Gate, Heading, Row } from "./common";
import { Archive } from "./notes";
import { PrayerAttendance } from "./prayer-attendance";
import { SharedPrayerPage } from "./prayer-history";
import { Gatherings, SundayWorship } from "./gatherings";
import { Visits } from "./visits";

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
      : "/space" + (view ? "/" + view : "") + (view === "notes" && noteKind === "reflection" ? "?kind=reflection" : "");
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
            <Archive actor={actor} initialKind={noteKind} />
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
              <Heading eyebrow="MY SPACE" title={t("mxStart")} subtitle={t("mxIntro")} />
              <section className="mx-record-links" aria-label={t("mxRecords")}>
                <h2>{t("mxRecords")}</h2>
                <Row href="/space/notes" icon={NotebookText} title={t("mxAllNotes")} sub={t("mxNotesSub")} />
                <Row href="/space/prayers" icon={Heart} title={t("mxPrayers")} sub={t("mxPrayersSub")} />
                <Row href="/space/attendance" icon={CalendarCheck} title={t("mxVisits")} sub={t("mxVisitsSub")} />
                <Row href="/community?kind=group" icon={Users} title={t("mxMyGroup")} sub={t("mxMyGroupSub")} />
                <Row href="/profile" icon={Settings} title={t("profile")} />
              </section>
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
