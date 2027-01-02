import type { NewFamilyApplicant } from "./types";

type AssignmentApplicant = Pick<NewFamilyApplicant, "convertedMemberId" | "convertedAt" | "status" | "registeredMember">;

/** Only a completed, linked, ordinary member can receive a first group assignment here. */
export function registeredNewFamilyAssignmentState(applicant: AssignmentApplicant) {
  if (!applicant.convertedMemberId) return "unregistered";
  const member = applicant.registeredMember;
  if (!member) return "unknown";
  if (member.groupId) return "assigned";
  if (applicant.status !== "completed" || !applicant.convertedAt || member.role !== "member" ||
    !["new", "active", "care"].includes(member.status)) return "ineligible";
  return "eligible";
}
