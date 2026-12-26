import { notFound, redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { canManageBulletin } from "@/lib/bulletin";
import { getVisibleNavItems } from "@/lib/navigation";
import { seattleDate } from "@/lib/prayer-meetings";
import { hasPermission, roles, type Role } from "@/lib/rbac";
import { upcomingSunday } from "@/lib/sermons";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { renderAccess } from "@/lib/supabase/individual-access";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { readWorshipTeamAssignments } from "@/lib/supabase/worship-team-access";
import { isSunday } from "@/lib/weekly-worship";
import { parseWorshipTask, worshipHref, type WorshipTeam } from "@/lib/worship-workspaces";
import { worshipDiagnostics } from "@/lib/worship-diagnostics";
import { readWorshipTeamWeek, worshipAction } from "./actions";
import { SourceReport } from "./source-report";
import { WorshipBoard } from "./worship-board";

export type WorshipParams = { date?: string; diagnose?: string; task?: string };

async function visibleTeamShortcuts(team?: WorshipTeam) {
  if (team !== "welcome" && team !== "groups") return [];
  const { supabase, user } = await getRequestAuth();
  if (!user) return [];
  const { data } = await getRenderMemberRow(supabase, user.id);
  const role = data?.role as Role | undefined;
  if (!role || !roles.includes(role)) return [];
  const access = role === "owner" || role === "admin" ? [] : await renderAccess();
  const paths = team === "welcome" ? ["/new-family"] : ["/calendar", "/groups", "/attendance"];
  if (team === "welcome" && (hasPermission(role, "attendance:extras:write") || access.includes("attendanceManage"))) {
    paths.push("/attendance");
  }
  return getVisibleNavItems(role, access).flatMap(item => paths.includes(item.href) ? [item.href] : []);
}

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
  const shortcuts = await visibleTeamShortcuts(team);
  let canSyncBulletin = false;
  if (team === "service" && day >= current && result.week.canBulletin) {
    const { user, supabase } = await getRequestAuth();
    if (user) {
      const member = await getRenderMemberRow(supabase, user.id);
      canSyncBulletin = !member.error && (canManageBulletin(member.data) || (await renderAccess()).includes("bulletin"));
    }
  }
  return <main className="main-content">
    <WorshipBoard key={`${day}:${team ?? ""}:${task ?? ""}`} initial={result.week} current={current}
      team={team} task={task} canSyncBulletin={canSyncBulletin} shortcuts={shortcuts} permittedTeams={permittedTeams} canDiagnose={!!diagnostics} />
  </main>;
}
