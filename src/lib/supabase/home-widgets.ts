import "server-only";
import { visibleWorshipTeams } from "@/lib/navigation";
import { getRenderNavigation, worshipTeamShortcutPaths } from "./render-navigation";
import { readWorshipTeamAssignments } from "./worship-team-access";

export async function getHomeWidgets() {
  // Both reads are request-cached and shared with the navigation layout.
  const [navigation, assigned] = await Promise.all([getRenderNavigation(), readWorshipTeamAssignments()]);
  const worship = navigation.items.find(item => item.href === "/worship");
  return {
    memberId: navigation.inboxMember,
    teams: visibleWorshipTeams(worship).map(team => ({
      team,
      // Permission to view all teams does not imply membership in all teams.
      assigned: assigned?.includes(team) ?? false,
      shortcuts: worshipTeamShortcutPaths(team, navigation),
    })),
  };
}

export type HomeWidgets = Awaited<ReturnType<typeof getHomeWidgets>>;
