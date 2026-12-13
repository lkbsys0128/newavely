"use client";

import { useId, useState } from "react";
import { useLanguage } from "../language-provider";
import type { Actor, Viewer } from "@/lib/member-space";
import { CalendarCheck, ChevronDown, Heart, NotebookText, Users } from "lucide-react";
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
  const communityHub = view === "community" && !session && (!kind || kind === "worship");
  const path =
    view === "community"
      ? "/community" + (session ? "?session=" + session : kind ? "?kind=" + kind : "")
      : "/space" + (view ? "/" + view : "");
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
          view === "notes" ? (
            <Archive actor={actor} />
          ) : view === "attendance" ? (
            <Visits actor={actor} />
          ) : communityHub ? (
            <CommunityHub key={kind || "overview"} actor={actor} initialWorshipOpen={kind === "worship"} />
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

function CommunityHub({ actor, initialWorshipOpen }: { actor: Actor; initialWorshipOpen: boolean }) {
  const { t } = useLanguage();
  const [worshipOpen, setWorshipOpen] = useState(initialWorshipOpen);
  const worshipPanel = useId();
  return (
    <>
      <h1 className="mx-community-title">{t("homeAccount")}</h1>
      <button
        className="mx-row mx-worship-toggle"
        type="button"
        aria-expanded={worshipOpen}
        aria-controls={worshipPanel}
        onClick={() => setWorshipOpen((open) => !open)}
      >
        <CalendarCheck size={22} aria-hidden />
        <strong>{t("mxSelfWorship")}</strong>
        <ChevronDown size={20} aria-hidden />
      </button>
      <div id={worshipPanel} className="mx-worship-panel" hidden={!worshipOpen}>
        {worshipOpen && <SundayWorship actor={actor} inline />}
      </div>
      <Row href="/community?kind=group" icon={Users} title={t("mxMyGroup")} />
      <Row href="/community?kind=prayer" icon={Heart} title={t("mxPrayer")} />
    </>
  );
}
