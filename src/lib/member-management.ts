import { hasPermission, type Role } from "./rbac";
import type { Group, Member } from "./types";

// Mirrors the server's member-edit scope; server actions and RLS remain authoritative.
export function canManageMemberDetail({
  role,
  currentMember,
  target,
  groups,
}: {
  role: Role;
  currentMember: Pick<Member, "id" | "groupId"> | undefined;
  target: Pick<Member, "id" | "groupId" | "role"> | null;
  groups: Pick<Group, "id" | "leaderMemberId">[];
}) {
  if (!target || !hasPermission(role, "members:write")) return false;
  if (target.role === "owner" && role !== "owner") return false;
  if (role !== "staff") return true;
  if (!currentMember) return false;
  if (target.id === currentMember.id) return true;
  if (!target.groupId) return false;
  return target.groupId === currentMember.groupId || groups.some(
    (group) => group.id === target.groupId && group.leaderMemberId === currentMember.id,
  );
}
