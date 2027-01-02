import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { newFamilyRegistrationLabel, registeredNewFamilyAssignmentState } from "../src/lib/new-family-assignment.ts";

const applicant = {
  status: "completed", convertedMemberId: "linked-member", convertedAt: "2026-12-10",
  registeredMember: { groupId: null, status: "new", role: "member" },
};

test("only first assignments of completed linked ordinary members are eligible", () => {
  for (const status of ["new", "active", "care"]) {
    assert.equal(registeredNewFamilyAssignmentState({ ...applicant, registeredMember: { ...applicant.registeredMember, status } }), "eligible");
  }
  assert.equal(registeredNewFamilyAssignmentState({ ...applicant, convertedMemberId: null }), "unregistered");
  assert.equal(registeredNewFamilyAssignmentState({ ...applicant, registeredMember: null }), "unknown");
  assert.equal(registeredNewFamilyAssignmentState({ ...applicant, registeredMember: { ...applicant.registeredMember, groupId: "existing" } }), "assigned");
  for (const variant of [{ status: "week_3" }, { convertedAt: null },
    { registeredMember: { ...applicant.registeredMember, status: "inactive" } },
    { registeredMember: { ...applicant.registeredMember, role: "leader" } }]) {
    assert.equal(registeredNewFamilyAssignmentState({ ...applicant, ...variant }), "ineligible");
  }
});

test("assignment action preserves authorization, active-group validation and concurrent-write protection", () => {
  const actions = readFileSync("src/app/actions.ts", "utf8");
  const action = actions.slice(actions.indexOf("export async function assignRegisteredNewFamilyGroup"), actions.indexOf("export async function mergeMemberProfile"));
  assert.match(action, /getAuthorizedCurrentMember\("new-family:write"\)/);
  assert.match(action, /hasPermission\(currentMember.role, "members:write"\)/);
  assert.match(action, /currentMember.role === "staff"/);
  assert.match(action, /\.eq\("id", applicant.converted_member_id\)/);
  assert.match(action, /\.is\("archived_year", null\)/);
  assert.match(action, /registeredNewFamilyAssignmentState/);
  assert.match(action, /\.is\("group_id", null\)\.eq\("updated_at", member.updated_at\)/);
  assert.match(action, /member.status === "new" && updated.status === "active"/);
  assert.doesNotMatch(action, /\.insert\(|convert_new_family_applicant|\.upsert\(/);
});

test("member registration label follows the connection, not course stage or restricted member details", () => {
  for (const status of ["new", "contacted", "week_1", "week_2", "week_3", "completed", "archived"]) {
    assert.equal(newFamilyRegistrationLabel({ ...applicant, status, convertedMemberId: null }), "newFamilyMemberUnregistered");
    assert.equal(newFamilyRegistrationLabel({ ...applicant, status }), "newFamilyMemberLinked");
    assert.equal(newFamilyRegistrationLabel({ ...applicant, status, registeredMember: null }), "newFamilyMemberLinked");
  }
});

test("new family UI retains existing permission checks and never offers duplicate conversion", () => {
  const dashboard = readFileSync("src/components/dashboard.tsx", "utf8");
  const page = dashboard.slice(dashboard.indexOf("export function NewFamilyPageContent"), dashboard.indexOf("function RegisteredNewFamilyAssignment("));
  assert.match(page, /<EditableForm [^>]*canEdit=\{canManageNewFamily\}/);
  assert.match(page, /selectedApplicant\.convertedMemberId \? \(\s*<RegisteredNewFamilyAssignment/);
  assert.match(page, /canAssign=\{canManageNewFamily && hasPermission\(user\.role, "members:write"\) && user\.role !== "staff"\}/);
  assert.match(page, /\) : canManageNewFamily \? \(\s*<form\s+action=\{convert\.action\}/);
});
