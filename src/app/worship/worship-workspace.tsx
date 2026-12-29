import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { myWorshipAccess } from "@/lib/supabase/worship-team-access";
import { isSunday } from "@/lib/weekly-worship";
import { ministryTeamHref, parseWorshipTask, tasksForWorshipView, worshipTaskView, worshipTeamHomeHref, worshipHref, type WorshipTeam } from "@/lib/worship-workspaces";
import { worshipDiagnostics } from "@/lib/worship-diagnostics";
import { readWorshipTeamWeek, worshipAction } from "./actions";
import { SourceReport } from "./source-report";
import { readWorshipMusicPlan } from "./music-actions";
import { readWorshipSongExportList } from "./song-export-actions";
import { readDuty, readDutyRoster } from "./duty-actions";
import { DutyReader } from "./duty-reader";
import { canUseSlidePreview, slideTarget } from "./announcements/slide-access";
import { readPrepPrayer } from "./prayer-actions";
import { WorshipBoard } from "./worship-board";

export type WorshipParams = { prayer?: string; date?: string; diagnose?: string; task?: string };

export async function WorshipWorkspace({ params, team }: { params: WorshipParams; team?: WorshipTeam }) {
  const { date, diagnose } = params;
  const task = parseWorshipTask(params.task, team);
  const requested = !team && diagnose === "1";
  if (params.task !== undefined && !task) notFound();
  if (requested && (typeof date !== "string" || !isSunday(date))) notFound();
  const current = upcomingSunday(seattleDate());
  const day = typeof date === "string" && isSunday(date) ? date : current;
  // Resolve isolated duty links without requesting a full board or loading other team tools.
  if (task && !requested) {
    const item = (await getRenderNavigation()).items.find(i => i.href === "/worship");
    if (item?.duties && !(team && item.worshipTeams?.includes(team))) {
      const entry = await readDuty({ task, day });
      if (!entry) redirect("/");
      return <main className="main-content"><DutyReader initial={entry} /></main>;
    }
  }
  let result = await worshipAction({ day });
  let permittedTeams: WorshipTeam[] | undefined;
  if ("error" in result && result.error === "wwForbidden" && !requested) {
    const access = await myWorshipAccess();
    const assigned = access?.teams;
    const first = access?.duties[0];
    if (task && !team) redirect("/");
    if (!team && !task && first && !assigned?.length) redirect(worshipHref(worshipTaskView(first.task), first.day));
    if (team && assigned?.includes(team)) {
      permittedTeams = assigned;
      result = await readWorshipTeamWeek(day, team);
    } else if (!team && assigned?.[0]) {
      redirect(worshipTeamHomeHref(assigned[0], day));
    }
  }
  if ("error" in result) {
    if (result.error === "wwForbidden") redirect("/");
    if (result.error === "wwLocked" && params.prayer === "1") {
      return <main className="main-content"><p><LocalizedText id="prayerLocked" /></p>
        <Link href="/worship" prefetch={false}><LocalizedText id="wwBackToBoard" /></Link></main>;
    }
    if (result.error === "wwLocked") redirect(worshipHref({ team, task }, current));
    return <main className="main-content"><LocalizedText id="wwError" /></main>;
  }
  if (team && tasksForWorshipView(team).length === 0) redirect(ministryTeamHref(team, day));
  const diagnostics = permittedTeams ? null
    : await worshipDiagnostics(day, result.week.editor || !!result.week.canManageOpening, requested);
  if (requested) {
    if (!diagnostics?.report) notFound();
    return <main className="main-content"><SourceReport day={day} report={diagnostics.report} /></main>;
  }
  const roster = !task && !team && result.week.canManageOpening && day >= current ? await readDutyRoster() : undefined;
  const navigation = (!task && !team) || team === "service" ? await getRenderNavigation() : null;
  // Match the announcement read policy for navigation. The destination still enforces its RPC policy.
  const canOpenAds = Boolean(navigation?.role && (
    ["owner", "admin", "leader"].includes(navigation.role) ||
    navigation.access.includes("pastoral") || navigation.access.includes("ministryLead") ||
    (permittedTeams ?? (await myWorshipAccess())?.teams)?.includes("service")
  ));
  const manager = navigation?.role === "owner" || navigation?.role === "admin";
  const canEditBulletin = Boolean(day >= current && result.week.canBulletin &&
    (manager || navigation?.access.includes("bulletin")));
  const canSyncBulletin = team === "service" && canEditBulletin;
  const [prayer, music, songExports] = await Promise.all([
    canEditBulletin && !team ? readPrepPrayer(day) : null,
    team === "music" ? readWorshipMusicPlan(day) : null,
    team === "service" ? readWorshipSongExportList(day) : null,
  ]);
  return <main className="main-content">
    <WorshipBoard key={`${day}:${team ?? ""}:${task ?? ""}`} initial={result.week} current={current} roster={roster}
      team={team} task={task} musicPlan={music && "plan" in music ? music.plan : undefined} songExports={songExports ?? undefined}
      slidePreview={team === "service" && await canUseSlidePreview() && (slideTarget()?.fn !== "nw-ads-v1-archive-read" || day === "2026-12-27")}
      prayer={canEditBulletin ? { initial: prayer, canPublish: manager || !!navigation?.access.includes("publish") } : undefined}
      canSyncBulletin={canSyncBulletin} canOpenAds={canOpenAds} permittedTeams={permittedTeams} canDiagnose={!!diagnostics} />
  </main>;
}
