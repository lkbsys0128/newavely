import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";

const { canManageMemberDetail } = loadTsModule("../src/lib/member-management.ts");
const currentMember = { id: "staff-a", groupId: "group-a" };
const groups = [{ id: "led-group", leaderMemberId: "staff-a" }];
const target = { id: "member-a", groupId: "group-a", role: "member" };
const canManage = (overrides = {}) => canManageMemberDetail({ role: "staff", currentMember, groups, target, ...overrides });

test("member edit scope matches staff own and led groups, including self", () => {
  assert.equal(canManage(), true);
  assert.equal(canManage({ target: { ...target, groupId: "led-group" } }), true);
  assert.equal(canManage({ target: { ...target, id: "staff-a", groupId: null } }), true);
  assert.equal(canManage({ target: { ...target, groupId: "group-b" } }), false);
  assert.equal(canManage({ target: { ...target, groupId: null } }), false);
  assert.equal(canManage({ currentMember: undefined }), false);
  assert.equal(canManage({ target: null }), false);
});

test("detail visibility does not grant member management to read-only roles", () => {
  for (const role of ["assistant", "welcome", "member"]) {
    assert.equal(canManage({ role }), false);
    assert.equal(canManage({ role, target: { ...target, id: "staff-a" } }), false);
  }
  for (const role of ["owner", "admin", "leader"]) {
    assert.equal(canManage({ role, target: { ...target, groupId: "group-b" } }), true);
  }
});

test("owner records remain editable only by an owner", () => {
  for (const role of ["admin", "leader", "staff", "assistant", "welcome", "member"]) {
    assert.equal(canManage({ role, target: { ...target, role: "owner" } }), false);
  }
  assert.equal(canManage({ role: "owner", target: { ...target, role: "owner" } }), true);
});

test("both member editors use target-scoped permissions without weakening server checks", () => {
  const dashboard = readFileSync(new URL("../src/components/dashboard.tsx", import.meta.url), "utf8");
  const detail = readFileSync(new URL("../src/components/member-detail.tsx", import.meta.url), "utf8");
  const actions = readFileSync(new URL("../src/app/actions.ts", import.meta.url), "utf8");
  const modal = dashboard.slice(dashboard.indexOf('id="member-detail"'), dashboard.indexOf('<PageView view="duplicate-candidates">'));
  assert.match(dashboard, /canManageSelectedMember = canManageMemberDetail/);
  assert.match(dashboard, /selectedMember && canManageSelectedMember\s*\? canDeleteMemberRole/);
  assert.doesNotMatch(modal, /disabled=\{!canManageMembers/);
  assert.match(dashboard, /selectedMember && \(\s*<ManagementDialog id="member-detail"/);
  assert.match(modal, /canDeleteSelectedMember && memberDeleteOpen \?/);
  assert.match(modal, /<DeputyRoleControl[^>]*member=\{selectedMember\}/);
  assert.match(detail, /canManageMembers = canManageMemberDetail/);
  assert.match(detail, /canEditProfile = canManageMembers \|\| isOwnProfile/);
  assert.match(detail, /<DeputyRoleControl[^>]*member=\{member\}/);
  assert.match(actions, /await assertStaffCanManageMember\(/);
});
