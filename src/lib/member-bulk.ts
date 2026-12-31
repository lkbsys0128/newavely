import type { Member } from "./types";
import { isMergedPlaceholderMember } from "./member-filters";

export type MemberPatch = Partial<Pick<Member, "status" | "groupId" | "baptismStatus">>;

export function canBulkEdit(member: Member) {
  return member.role !== "admin" && member.role !== "owner" &&
    !(member.status === "new" && member.authUserId) && !isMergedPlaceholderMember(member);
}

// Send only the reviewed fields, not contact details, notes or attendance history.
export function memberSnapshot({ id, name, authUserId, role, status, groupId, baptismStatus }: Member) {
  return { id, name, authUserId, role, status, groupId, baptismStatus };
}

export function memberChanges(member: Member, patch: MemberPatch) {
  return (["status", "groupId", "baptismStatus"] as const)
    .filter(key => patch[key] !== undefined && patch[key] !== member[key]);
}

export function blockedLeaderChange(member: Member, patch: MemberPatch, leaders: Set<string>) {
  return leaders.has(member.id) && (
    (patch.groupId !== undefined && patch.groupId !== member.groupId) ||
    (patch.status !== member.status && (patch.status === "new" || patch.status === "inactive"))
  );
}
