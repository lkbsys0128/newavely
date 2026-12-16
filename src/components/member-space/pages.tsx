"use client";

import { useLanguage } from "../language-provider";
import { useEffect, useState } from "react";
import type { Actor, Viewer } from "@/lib/member-space";
import { CalendarCheck, Heart, NotebookText, Users } from "lucide-react";
import { Gate, Heading, Row } from "./common";
import { Archive } from "./notes";
import { Gatherings, SundayWorship, Visits } from "./gatherings";

// The check-in code travels in a fragment, never in the server URL or OAuth cookie.
function useScannedCode(session: string | undefined, viewer: Viewer) {
  const [scan, setScan] = useState<{ session: string; code: string; sequence: number }>();
  useEffect(() => {
    if (!session) return;
    const accept = (code: string) => {
      setScan((previous) => ({ session, code, sequence: (previous?.sequence ?? 0) + 1 }));
    };
    const capture = (url: URL) => {
      if (url.searchParams.get("session") !== session) return;
      const code = /^#check=([A-F0-9]{6})$/.exec(url.hash)?.[1];
      if (code && url.href === location.href) history.replaceState(history.state, "", url.pathname + url.search);
      const key = "newavely-checkin";
      try {
        if (viewer === "guest") {
          if (code) sessionStorage.setItem(key, JSON.stringify({ session, code, expires: Date.now() + 600000 }));
          return;
        }
        const saved = sessionStorage.getItem(key);
        sessionStorage.removeItem(key);
        if (!code && saved && viewer !== "pending") {
          const pending = JSON.parse(saved);
          if (pending.session === session && pending.expires > Date.now() && /^[A-F0-9]{6}$/.test(pending.code))
            accept(pending.code);
        }
      } catch {
        // Storage may be disabled. Manual entry remains available after login.
      }
      if (code && typeof viewer === "object") accept(code);
    };
    // The router may already have cleared the fragment by the time this event runs.
    const onHashChange = (event: HashChangeEvent) => capture(new URL(event.newURL));
    const timer = window.setTimeout(() => capture(new URL(location.href)), 0);
    window.addEventListener("hashchange", onHashChange);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("hashchange", onHashChange);
    };
  }, [session, viewer]);
  return scan?.session === session ? scan : undefined;
}

export function SpacePage({
  viewer,
  view = "",
  kind,
  session,
  prayer,
}: {
  viewer: Viewer;
  view?: string;
  kind?: string;
  session?: string;
  prayer?: string;
}) {
  const { locale, t } = useLanguage();
  const scanned = useScannedCode(session, viewer);
  const communityHub = view === "community" && !session && !prayer && (!kind || kind === "worship");
  const path =
    view === "community"
      ? "/community" + (session ? "?session=" + session : prayer ? "?prayer=" + prayer : kind ? "?kind=" + kind : "")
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
            <Gatherings key={path} actor={actor} kind={prayer ? "prayer" : kind} prayer={prayer}
              session={session} scanned={scanned} shared={view === "prayers"} />
          ) : (
            <Archive actor={actor} recent>
              <Heading eyebrow="MY SPACE" title={t("mxStart")} subtitle={t("mxIntro")} />
              <Row href="/space/notes" icon={NotebookText} title={t("mxAllNotes")} sub={t("mxNotesSub")} />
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
  return (
    <>
      <h1 className="mx-community-title">{t("homeAccount")}</h1>
      <SundayWorship actor={actor} initiallyExpanded={initialWorshipOpen} />
      <Row href="/community?kind=group" icon={Users} title={t("mxMyGroup")} />
      <Row href="/community?kind=prayer" icon={Heart} title={t("mxPrayer")} />
    </>
  );
}
