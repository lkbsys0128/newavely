import { getVisibleNavItems, navItems } from "./navigation";
import { hasPermission, type Role } from "./rbac";
import type { MessageKey } from "./i18n";

export type ViewRole = Role | "guest" | "pending";
export const roleViewLabels: Record<ViewRole, MessageKey> = { owner: "roleOwner", admin: "roleAdmin", leader: "roleLeader", staff: "roleStaff", assistant: "roleAssistant", welcome: "roleWelcome", member: "roleMember", guest: "roleGuest", pending: "rolePending" };
export function canInspectRoleViews(state: string, role: string) { return state === "ready" && role === "owner"; }
export function roleViewSnapshot(role: ViewRole) {
  const registered = role !== "guest" && role !== "pending";
  const visible = new Map(getVisibleNavItems(registered ? role : null).map(item => [item.href, item]));
  const admin = registered && hasPermission(role, "roles:manage");
  const scope: MessageKey = !registered ? "scopePublic" : role === "welcome" ? "scopeWelcome" : role === "member" ? "scopeSelf" : role === "staff" || role === "assistant" ? "scopeGroup" : "scopeAll";
  return { scope, rows: navItems.map(item => ({ ...item, ...visible.get(item.href), visible: visible.has(item.href), detail: (
    item.href === "/prayer-request" ? "pastoralPrayerScope"
      : !registered ? item.public ? "scopePublic" : "scopeUnavailable"
      : item.href === "/worship" ? admin ? "wwPermission" : role === "leader" ? "wwRead" : "scopeUnavailable"
      : item.explicitGrant ? visible.has(item.href) ? "pastoralOwnerScope" : "scopeUnavailable"
      : item.requiredPermission && !hasPermission(role, item.requiredPermission) ? "scopeUnavailable"
      : item.href === "/praise" ? "praiseScope"
      : item.href === "/profile" ? "scopeSelf"
      : item.href === "/" ? "scopeShared"
      : item.href === "/calendar" ? admin ? "scopeCalendarManage" : "scopeCalendarRead"
      : item.href === "/guide" ? "scopePublic"
      : item.href === "/links" ? hasPermission(role, "links:write") ? "scopeLinksManage" : "scopeLinksRead"
      : item.href === "/feedback" ? admin ? "scopeFeedbackManage" : "scopeFeedback"
      : item.href === "/members" || item.href === "/groups" ? role === "welcome" ? "scopeSelf" : scope
      : item.href === "/bulletin" || item.href === "/sermons" ? admin ? "scopeBulletinAdmin" : item.href === "/bulletin" ? "scopeBulletinRead" : "scopeUnavailable"
      : item.href === "/prayer" ? "scopePrayerEdit"
      : item.href === "/permissions" ? admin ? "scopePermissionManage" : "scopePermissionRead"
      : item.href === "/audit" ? admin ? "scopeAudit" : "scopeUnavailable" : scope
  ) as MessageKey })) };
}
