import { notFound, redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { getRenderNavigation, worshipTeamShortcutPaths } from "@/lib/supabase/render-navigation";
import { readWorshipTeamAssignments } from "@/lib/supabase/worship-team-access";
import { isSunday } from "@/lib/weekly-worship";
import { parseWorshipTask, worshipHref, type WorshipTeam } from "@/lib/worship-workspaces";
import { worshipDiagnostics } from "@/lib/worship-diagnostics";
import { readWorshipTeamWeek, worshipAction } from "./actions";
import { SourceReport } from "./source-report";
import { readWorshipMusicPlan } from "./music-actions";
import { readWorshipSongExportList } from "./song-export-actions";
import { WorshipBoard } from "./worship-board";

export type WorshipParams = { date?: string; diagnose?: string; task?: string };

export async function WorshipWorkspace({ params, team }: { params: WorshipParams; team?: WorshipTeam }) {
  const { date, diagnose } = params;
  const task = parseWorshipTask(params.task, team);
  const requested = !team && diagnose === "1";
  if (params.task !== undefined && !task) notFound();
  if (requested && (typeof date !== "string" || !isSunday(date))) notFound();
  const current = upcomingSunday(seattleDate());
  const day = typeof date === "string" && isSunday(date) ? date : current;
  let result = await worshipAction({ day });
  let permittedTeams: WorshipTeam[] | undefined;
  if ("error" in result && result.error === "wwForbidden" && !requested && (!task || team)) {
    const assigned = await readWorshipTeamAssignments();
    if (team && assigned?.includes(team)) {
      permittedTeams = assigned;
      result = await readWorshipTeamWeek(day, team);
    } else if (!team && assigned?.[0]) {
      redirect(worshipHref({ team: assigned[0] }, day));
    }
  }
  if ("error" in result) {
    if (result.error === "wwForbidden") redirect("/");
    if (result.error === "wwLocked") redirect(worshipHref({ team, task }, current));
    return <main className="main-content"><LocalizedText id="wwError" /></main>;
  }
  const diagnostics = permittedTeams ? null
    : await worshipDiagnostics(day, result.week.editor || !!result.week.canManageOpening, requested);
  if (requested) {
    if (!diagnostics?.report) notFound();
    return <main className="main-content"><SourceReport day={day} report={diagnostics.report} /></main>;
  }
  const showTeamShortcuts = team === "welcome" || team === "groups" || team === "admin";
  const checkBulletinAccess = team === "service" && day >= current && result.week.canBulletin;
  const navigation = showTeamShortcuts || checkBulletinAccess ? await getRenderNavigation() : null;
  const shortcuts = showTeamShortcuts && navigation ? worshipTeamShortcutPaths(team, navigation) : [];
  const canSyncBulletin = Boolean(checkBulletinAccess && navigation &&
    (navigation.role === "owner" || navigation.role === "admin" || navigation.access.includes("bulletin")));
  const music = team === "music" ? await readWorshipMusicPlan(day) : null;
  const songExports = team === "service" ? await readWorshipSongExportList(day) : null;
  return <main className="main-content">
    <WorshipBoard key={`${day}:${team ?? ""}:${task ?? ""}`} initial={result.week} current={current}
      team={team} task={task} musicPlan={music && "plan" in music ? music.plan : undefined} songExports={songExports ?? undefined}
      canSyncBulletin={canSyncBulletin} shortcuts={shortcuts} permittedTeams={permittedTeams} canDiagnose={!!diagnostics} />
  </main>;
}
