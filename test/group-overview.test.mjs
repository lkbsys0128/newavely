import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { groupOverview } = appModuleLoader()("src/lib/group-overview.ts");
const group = { id: "a", name: "소망순" };
const events = [6, 13, 20, 27].map(day => ({
  id: String(day), eventDate: "2026-12-" + String(day).padStart(2, "0"), title: "주일 예배",
}));
function member(statuses, extra = {}) {
  return {
    groupId: group.id, status: "active", email: "member@example.test", customFields: {},
    attendanceHistory: statuses.flatMap((status, i) => status ? [{ ...events[i], eventId: events[i].id, status }] : []),
    ...extra,
  };
}
const summary = (...members) => groupOverview(group, members, events, "2026-12-27", 4);

test("weekly marks count unchecked meetings as absences but leave missing events empty", () => {
  const { rows, rates } = summary(member(["absent", null, "excused"]));
  assert.deepEqual([...rates], [0, null]);
  assert.deepEqual(Array.from(rows[0].stats[0].recent, m => m.status), ["absent", "absent", "excused", "absent"]);
  assert.equal(rows[0].stats[1].recent.length, 0);
});

test("follow-up combines consecutive explicit and unchecked absences and respects today's check-in", () => {
  const streak = statuses => summary(member(statuses)).rows[0].stats[0].streak;
  assert.equal(streak(["present", "absent", "absent"]), 2);
  assert.equal(streak(["absent", "absent", "absent", "present"]), 0);
  assert.equal(streak(["absent", null, "absent", "absent"]), 3);
  assert.equal(streak(["absent", "excused", "absent"]), 1);
});

test("restricted directories never produce personal marks or partial percentages", () => {
  const hidden = member(["absent", "absent", "absent"], { attendanceHistoryHidden: true });
  const { rows, rates } = summary(member(["present"]), hidden, member([], { groupId: "b" }));
  assert.equal(rates, null);
  assert.equal(rows.length, 2);
  assert.equal(rows[1].stats, null);
  assert.equal(groupOverview({ ...group, name: "공동체 리더" }, [member(["present"])], events, "2026-12-27", 4).rows[0].stats, null);
});

test("rates deduplicate same-day meetings, scope the period, and exclude test and inactive records", () => {
  const list = [member(["present"]), member([], { status: "inactive" }), member([], { customFields: {test_account:true} })];
  const source = [...events, { ...events[0], id: "duplicate" }, { ...events[0], eventDate: "2026-11-29", id: "prior" }];
  const rate = weeks => groupOverview(group, list, source, "2026-12-27", weeks).rates[0];
  assert.equal(rate(4), 25);
  assert.equal(rate(12), 20);
});
