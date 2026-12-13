"use client";

import { useLanguage } from "../language-provider";
import type { Viewer } from "@/lib/member-space";
import { CalendarCheck, Heart, NotebookText, Users } from "lucide-react";
import { Gate, Heading, Row } from "./common";
import { Archive } from "./notes";
import { Gatherings, SundayWorship, Visits } from "./gatherings";

export function SpacePage({
  viewer,
  view = "",
  kind,
  session,
}: {
  viewer: Viewer;
  view?: string;
  kind?: string;
  session?: string;
}) {
  const { locale, t } = useLanguage();
  const path =
    view === "community"
      ? "/community" + (session ? "?session=" + session : kind ? "?kind=" + kind : "")
      : "/space" + (view ? "/" + view : "");
  return (
    <main className="main-content mx" lang={locale}>
      {typeof viewer === "string" && (
        <Heading
          eyebrow={view === "community" ? "COMMUNITY" : "MY SPACE"}
          title={t(view === "community" ? "mxGather" : "mxStart")}
          subtitle={t(view === "community" ? "mxGatherSub" : "mxIntro")}
        />
      )}
      <Gate viewer={viewer} path={path}>
        {(actor) =>
          view === "notes" ? (
            <Archive actor={actor} />
          ) : view === "attendance" ? (
            <Visits actor={actor} />
          ) : view === "community" && kind === "worship" && !session ? (
            <SundayWorship actor={actor} />
          ) : view === "community" || view === "prayers" ? (
            <Gatherings actor={actor} kind={kind} session={session} shared={view === "prayers"} />
          ) : (
            <Archive actor={actor} recent>
              <Heading eyebrow="MY SPACE" title={t("mxStart")} subtitle={t("mxIntro")} />
              <Row href="/space/notes" icon={NotebookText} title={t("mxNotes")} sub={t("mxNotesSub")} />
              <Row href="/space/prayers" icon={Heart} title={t("mxPrayers")} sub={t("mxPrayersSub")} />
              <Row
                href="/space/attendance"
                icon={CalendarCheck}
                title={t("mxVisits")}
                sub={t("mxVisitsSub")}
              />
              <Row href="/community?kind=group" icon={Users} title={t("mxMyGroup")} sub={t("mxMyGroupSub")} />
            </Archive>
          )
        }
      </Gate>
    </main>
  );
}
