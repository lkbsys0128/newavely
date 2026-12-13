import { hasPermission, roles, type Role, type Permission } from "./rbac";
import type { MessageKey } from "./i18n";

// The public catalogue describes the existing checks. It never grants access itself.
const base = {
  "members:read": "pcDirectory", "members:write": "pcEdit",
  "groups:read": "pcGroup", "groups:write": "pcGroupsEdit",
  "sensitive:read": "pcSensitive",
  "attendance:read": "pcAttendance", "attendance:write": "pcCheck",
  "attendance:extras:read": "pcExtra", "attendance:extras:write": "pcExtraEdit",
  "new-family:read": "pcNew", "new-family:write": "pcNewEdit",
  "links:read": "scopeLinksRead", "links:write": "pcAddLinks",
  "roles:manage": "pcManage", "owner:manage": "pcOwner",
} satisfies Record<Permission, MessageKey>;

const derived = {
  roster: ["members:write", "pcRoster"],
  deputies: ["members:write", "pcDeputies"],
  events: ["members:write", "pcEvents"],
  bulletin: ["roles:manage", "pcDraft"],
  publish: ["roles:manage", "pcPublish"],
  sheetSync: ["roles:manage", "pcSheets"],
  sermons: ["roles:manage", "pcSermons"],
  calendar: ["roles:manage", "scopeCalendarManage"],
  feedback: ["roles:manage", "scopeFeedbackManage"],
  audit: ["roles:manage", "scopeAudit"],
  accounts: ["roles:manage", "pcAccounts"],
  removeLinks: ["roles:manage", "pcRemoveLinks"],
} as const satisfies Record<string, readonly [Permission, MessageKey]>;

export type Capability = Permission | keyof typeof derived;
export const individualKeys = ["bulletin","publish","sheetSync","sermons","calendar"] as const satisfies readonly Capability[];
export type IndividualKey = typeof individualKeys[number];
export function isIndividualKey(key: unknown): key is IndividualKey {
  return individualKeys.some(value => value === key);
}
export type IndividualAccess = {
  id: string; member_id: string; capability: IndividualKey; reason: string | null;
  status: "pending" | "granted" | "cancelled" | "rejected" | "revoked" | "expired";
  expires_on: string | null; decision: string | null; updated_at: string;
};
export const sections: { title: MessageKey; items: Capability[] }[] = [
  { title: "pcDelegable", items: [...individualKeys] },
  { title: "pcPeople", items: ["members:read","groups:read","roster","members:write","deputies","groups:write","sensitive:read"] },
  { title: "attendance", items: ["attendance:read","attendance:write","events","attendance:extras:read","attendance:extras:write"] },
  { title: "pcWelcome", items: ["new-family:read","new-family:write"] },
  { title: "pcCommunity", items: ["links:read","links:write","removeLinks","feedback"] },
  { title: "pcOperation", items: ["accounts","roles:manage","audit","owner:manage"] },
];
export const capabilities = sections.flatMap(section => section.items);
export function permissionName(key: Capability): MessageKey {
  return key in base ? base[key as Permission] : derived[key as keyof typeof derived][1];
}
export function allowed(role: Role, key: Capability) {
  return hasPermission(role, key in base ? key as Permission : derived[key as keyof typeof derived][0]);
}
export function eligibleRoles(key: Capability) {
  return [...roles].reverse().filter(role => allowed(role, key) && (role !== "owner" || key === "owner:manage"));
}
export function changeChoices(actor: Role, current: Role) {
  if (actor === "owner") return roles.filter(role => role !== current);
  if (current === "owner") return [];
  if (actor === "admin") return roles.filter(role => role !== current && role !== "owner");
  if (actor !== "leader" && actor !== "staff") return [];
  return (["member","assistant"] as Role[]).filter(role => (current === "member" || current === "assistant") && role !== current);
}
export function gained(from: Role, to: Role) {
  return capabilities.filter(key => !allowed(from,key) && allowed(to,key));
}
export const scopeKeys = {
  owner: "pcOwnerScope", admin: "pcAdminScope", leader: "pcLeaderScope", staff: "pcStaffScope",
  assistant: "pcAssistantScope", welcome: "scopeWelcome", member: "scopeSelf",
} satisfies Record<Role, MessageKey>;

export type RoleTarget = { id: string; name: string; role: Role; linked?: boolean; groupName?: string | null; email?: string | null };
export type PermissionRequest = {
  id: string; member_id: string; previous_role: Role; requested_role: Role; capability: Capability;
  status: "pending" | "approved" | "rejected" | "cancelled"; reason: string; created_at: string;
};
