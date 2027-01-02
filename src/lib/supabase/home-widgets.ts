import "server-only";
import { getHomeShortcuts, visibleWorshipTeams } from "@/lib/navigation";
import { hasPermission } from "@/lib/rbac";
import { getRenderNavigation, worshipTeamShortcutPaths } from "./render-navigation";
import { readWorshipTeamAssignments } from "./worship-team-access";

export async function getHomeWidgets() {
  // Both reads are request-cached and shared with the navigation layout.
  const [navigation, assigned] = await Promise.all([getRenderNavigation(), readWorshipTeamAssignments()]);
  const worship = navigation.items.find(item => item.href === "/worship");
  const { role, access } = navigation;
  // Derive the widget from the same server-authorized navigation, not client preferences.
  const attendance = role && navigation.items.some(item => item.href === "/attendance") ? {
    canCheck: hasPermission(role, "attendance:write") || access.includes("attendanceCheck"),
    canManageExtraCounts: hasPermission(role, "attendance:extras:write") || access.includes("attendanceManage"),
  } : null;
  return {
    memberId: navigation.inboxMember,
    attendance,
    workShortcuts: getHomeShortcuts(role, navigation.items, attendance),
    teams: visibleWorshipTeams(worship).map(team => ({
      team,
      // Permission to view all teams does not imply membership in all teams.
      assigned: assigned?.includes(team) ?? false,
      shortcuts: worshipTeamShortcutPaths(team, navigation),
    })),
  };
}

export type HomeWidgets = Awaited<ReturnType<typeof getHomeWidgets>>;
