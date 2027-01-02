import "server-only";
import { cache } from "react";
import { getVisibleNavItems } from "@/lib/navigation";
import type { IndividualKey } from "@/lib/permission-center";
import { hasPermission, roles, type Role } from "@/lib/rbac";
import { isRegisteredMember } from "@/lib/registration-access";
import { measureServerWork } from "@/lib/server-performance";
import type { WorshipTeam } from "@/lib/worship-workspaces";
import { getRenderMemberRow } from "./current-member-row";
import { hasSupabaseEnv } from "./env";
import { renderAccess } from "./individual-access";
import { spaceEnabled } from "./member-space";
import { getRequestAuth } from "./request-auth";
import { hasRequestSessionCookie } from "./request-session";
import { myWorshipAccess } from "./worship-team-access";

async function getCurrentNavState(): Promise<{ role: Role | null; signedIn: boolean; inboxMember?: string }> {
  const signedOut = { role: null, signedIn: false };
  if (!hasSupabaseEnv()) return signedOut;

  try {
    if (!(await hasRequestSessionCookie())) return signedOut;
    const { supabase, user } = await getRequestAuth();
    if (!user) return signedOut;

    const { data } = await measureServerWork("query.navigation-member", () => getRenderMemberRow(supabase, user.id));
    if (!isRegisteredMember(data)) return { role: null, signedIn: true };
    const role = data?.role;
    return { role: roles.includes(role as Role) ? (role as Role) : null, signedIn: true, inboxMember: data?.id };
  } catch {
    return signedOut;
  }
}

export const getRenderNavigation = cache(async () => {
  const viewer = await getCurrentNavState();
  const { role } = viewer;
  const baseItems = getVisibleNavItems(role, [], spaceEnabled);
  const [access, worship]: [IndividualKey[], Awaited<ReturnType<typeof myWorshipAccess>>] = await Promise.all([
    role ? renderAccess() : [],
    role && !baseItems.some(item => item.href === "/worship") ? myWorshipAccess() : null,
  ]);
  const teams = worship?.teams;
  const items = access.length || teams?.length || worship?.duties.length || worship?.shared
    ? getVisibleNavItems(role, access, spaceEnabled, teams ?? [], worship?.duties ?? [], worship?.shared) : baseItems;
  return { ...viewer, items, access };
});

export function worshipTeamShortcutPaths(team: WorshipTeam, { role, items, access }: Awaited<ReturnType<typeof getRenderNavigation>>) {
  if (!role) return [];
  const paths = team === "welcome" ? ["/new-family"]
    : team === "groups" ? ["/calendar", "/groups", "/attendance", "/sermons"]
    : team === "service" ? ["/sermons"]
    : team === "admin" ? ["/calendar", "/links"] : [];
  if (team === "welcome" && (hasPermission(role, "attendance:extras:write") || access.includes("attendanceManage"))) {
    paths.push("/attendance");
  }
  return items.flatMap(item => paths.includes(item.href) ? [item.href] : []);
}
