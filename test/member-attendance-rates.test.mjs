import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";
const { memberAttendanceRates, attendancePeriodStart } = loadTsModule("../src/lib/member-attendance-rates.ts");
const { scopeMembersForRole } = loadTsModule("../src/lib/member-visibility.ts");
const events = [
  { id: "a", title: "주일 예배", eventDate: "2026-11-01" },
  { id: "b", title: "주일 예배", eventDate: "2026-11-08" },
  { id: "c", title: "주일 예배", eventDate: "2026-11-15" },
  { id: "d", title: "순모임", eventDate: "2026-11-01" },
];
const member = { id: "person", email: "", groupId: "g", groupName: "순", customFields: {}, attendanceHistory: [
  { eventId: "a", status: "present" }, { eventId: "b", status: "excused" }, { eventId: "d", status: "absent" },
] };
test("individual rate separates worship and group with unconfirmed and excused counts", () => {
  const [worship, group] = memberAttendanceRates(member, events, "", "2026-11-29");
  assert.equal(worship.rate, 33); assert.equal(worship.total, 3);
  assert.equal(worship.excused, 1); assert.equal(worship.unconfirmed, 1);
  assert.equal(group.rate, 0); assert.equal(group.unconfirmed, 1);
});
test("inclusive range, duplicate dates, missing events and empty periods", () => {
  const duplicate = { ...events[0], id: "duplicate" };
  assert.equal(memberAttendanceRates(member, [...events, duplicate], "2026-11-01", "2026-11-08")[0].rate, 50);
  assert.equal(memberAttendanceRates(member, [], "", "2026-11-29")[0].rate, null);
  assert.equal(attendancePeriodStart("2026-11-29", 4), "2026-11-02");
});
for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
  test(`rates respect scoped histories for ${role}`, () => {
    const own = { ...member, id: "viewer" };
    const other = { ...member, id: "other", groupId: "other-group" };
    const scoped = scopeMembersForRole({ role, currentMemberId: "viewer", groups: [{ id: "g", leaderMemberId: "viewer" }], members: [own, member, other] });
    assert.notEqual(memberAttendanceRates(scoped[0], events, "", "2026-11-29"), null);
    assert.equal(memberAttendanceRates(scoped[2], events, "", "2026-11-29") === null, !["owner", "admin", "leader"].includes(role));
    if (role === "staff") assert.notEqual(memberAttendanceRates(scoped[1], events, "", "2026-11-29"), null);
  });
}
