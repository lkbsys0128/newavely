import { participationKindAt, type ParticipationKind } from "./member-participation";
import type { Role } from "@/lib/rbac";
import type { Member } from "@/lib/types";

export type AccountKind = "member" | "ministry" | "test";

export function getAccountKind(fields: Record<string, unknown>): AccountKind {
  if (fields.ministry_account === true) return "ministry";
  return fields.test_account === true ? "test" : "member";
}

export type MemberFilters = {
  query: string;
  groupId: string;
  role: Role | "all";
  status: Member["status"] | "all";
  account: "all" | "connected" | "unconnected" | AccountKind;
  participation?: ParticipationKind | "all";
  participationDate?: string;
};

export type DuplicateMemberCandidate = {
  key: string;
  reasonLabel: string;
  members: Member[];
};

export const defaultMemberFilters: MemberFilters = {
  query: "",
  groupId: "all",
  role: "all",
  status: "all",
  account: "all",
  participation: "all",
};

export type MemberRosterFilterState = { filters: MemberFilters; showInactive: boolean };

export function updateMemberRosterFilterState(
  current: MemberRosterFilterState,
  change: { filters: Partial<MemberFilters> } | { showInactive: boolean } | { reset: true },
): MemberRosterFilterState {
  if ("reset" in change) return { filters: defaultMemberFilters, showInactive: false };
  if ("showInactive" in change) {
    return {
      showInactive: change.showInactive,
      filters: !change.showInactive && current.filters.status === "inactive"
        ? { ...current.filters, status: "all" }
        : current.filters,
    };
  }
  const filters = { ...current.filters, ...change.filters };
  // Choosing an inactive status must include inactive members, including restored filters.
  return { filters, showInactive: current.showInactive || filters.status === "inactive" };
}

export function isMergedPlaceholderMember(member: Pick<Member, "email">) {
  return member.email.trim().toLowerCase().endsWith("@merged.local");
}

export function isTestAccountMember(member: Pick<Member, "customFields">) {
  return member.customFields.test_account === true;
}

export function isStatsExcludedMember(member: Pick<Member, "email" | "customFields">) {
  return isMergedPlaceholderMember(member) || getAccountKind(member.customFields) !== "member";
}

export function isAttendanceRosterMember(member: Pick<Member, "status" | "groupId" | "email" | "customFields">) {
  const eligibleStatus = member.status === "active" || member.status === "care" ||
    (member.status === "new" && Boolean(member.groupId));
  return eligibleStatus && !isStatsExcludedMember(member);
}

export function filterMembers(members: Member[], filters: MemberFilters) {
  const normalizedQuery = filters.query.trim().toLowerCase();

  return members.filter((member) => {
    if (isMergedPlaceholderMember(member)) return false;
    if (filters.groupId === "unassigned" && member.groupId) return false;
    if (filters.groupId !== "all" && filters.groupId !== "unassigned" && member.groupId !== filters.groupId) {
      return false;
    }

    if (filters.role !== "all" && member.role !== filters.role) return false;
    if (filters.status !== "all" && member.status !== filters.status) return false;
    if (filters.participation && filters.participation !== "all" &&
      (!member.participationHistory || !filters.participationDate || participationKindAt(member, filters.participationDate) !== filters.participation)) return false;
    if (filters.account === "connected" && !member.authUserId) return false;
    if (filters.account === "unconnected" && member.authUserId) return false;

    if (["member", "ministry", "test"].includes(filters.account) &&
        filters.account !== getAccountKind(member.customFields)) return false;

    if (!normalizedQuery) return true;

    return [
      member.name,
      member.displayName,
      typeof member.customFields.english_name === "string" ? member.customFields.english_name : "",
      member.email,
      member.phone,
      member.groupName,
      member.role,
      member.status,
      member.address,
      member.baptismStatus,
      member.notes,
    ]
      .join(" ")
      .toLowerCase()
      .includes(normalizedQuery);
  });
}

export function findPotentialDuplicateMembers(members: Member[]): DuplicateMemberCandidate[] {
  const candidates = new Map<string, DuplicateMemberCandidate>();

  function addCandidate(key: string, reasonLabel: string, candidateMembers: Member[]) {
    const actionableMembers = candidateMembers.filter((member) => member.status !== "inactive" || member.authUserId);
    const hasLinked = actionableMembers.some((member) => member.authUserId);
    const hasUnlinkedActive = actionableMembers.some((member) => !member.authUserId && member.status !== "inactive");

    if (actionableMembers.length < 2 || !hasLinked || !hasUnlinkedActive) return;
    candidates.set(key, { key, reasonLabel, members: actionableMembers });
  }

  const byPhone = new Map<string, Member[]>();
  const byName = new Map<string, Member[]>();

  for (const member of members) {
    const phoneKey = member.phone.replace(/\D/g, "");
    if (phoneKey.length >= 7) {
      byPhone.set(phoneKey, [...(byPhone.get(phoneKey) ?? []), member]);
    }

    const nameKey = member.name.replace(/\s+/g, "").toLowerCase();
    if (nameKey.length >= 2) {
      byName.set(nameKey, [...(byName.get(nameKey) ?? []), member]);
    }
  }

  for (const [phone, candidateMembers] of byPhone.entries()) {
    addCandidate(`phone:${phone}`, `연락처 중복 ${candidateMembers[0]?.phone ?? ""}`, candidateMembers);
  }

  for (const [name, candidateMembers] of byName.entries()) {
    addCandidate(`name:${name}`, `이름 중복 ${candidateMembers[0]?.name ?? ""}`, candidateMembers);
  }

  return [...candidates.values()].sort((a, b) => a.reasonLabel.localeCompare(b.reasonLabel));
}
