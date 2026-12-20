import assert from "node:assert/strict";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";

const { attendanceNote, formatAttendanceNote, makeAttendanceFollowupUnits, buildAttendanceFollowup, completedAttendanceRange } =
  loadTsModule("../src/lib/attendance-followup.ts");

test("reason categories round trip with optional text and leave legacy notes readable", () => {
  const note = formatAttendanceNote("오전 근무\n다음 주부터 참석", "work");
  assert.deepEqual({ ...attendanceNote(note) }, { category: "work", text: "오전 근무\n다음 주부터 참석" });
  assert.deepEqual({ ...attendanceNote(formatAttendanceNote(null, "health")) }, { category: "health", text: "" });
  assert.equal(formatAttendanceNote("가족 일정"), "가족 일정");
  assert.deepEqual({ ...attendanceNote("가족 일정") }, { category: undefined, text: "가족 일정" });
  assert.equal(attendanceNote("Imported from 2026 annual attendance CSV").text, "");
});

test("pastoral follow-up counts each event type once per date and respects hidden history", () => {
  const units = makeAttendanceFollowupUnits([
    { id: "w4", title: "주일 예배", eventDate: "2026-12-20" },
    { id: "w3", title: "주일 예배", eventDate: "2026-12-13" },
    { id: "g3", title: "순모임", eventDate: "2026-12-13" },
    { id: "w2", title: "주일 예배", eventDate: "2026-12-06" },
    { id: "duplicate", title: "주일 예배", eventDate: "2026-12-06" },
    { id: "w1", title: "주일 예배", eventDate: "2026-11-29" },
  ]);
  const [row, hidden] = buildAttendanceFollowup([
    { id: "visible", attendanceHistory: [
      { eventId: "w3", status: "excused", note: "가족 일정" },
      { eventId: "g3", status: "excused", note: formatAttendanceNote(null, "family") },
      { eventId: "w2", status: "excused", note: formatAttendanceNote("진료", "health") },
      { eventId: "duplicate", status: "present" },
      { eventId: "w1", status: "absent" },
    ] },
    { id: "hidden", attendanceHistoryHidden: true, attendanceHistory: [] },
  ], units);
  assert.equal(row.total, 5);
  assert.equal(row.rate, 20);
  assert.equal(row.present, 1);
  assert.equal(row.streak, 1);
  assert.equal(row.unconfirmed, 2);
  assert.deepEqual(Array.from(row.excuses, ({ category }) => category).sort(), ["family", "unclassified"]);
  assert.equal(hidden, undefined);
});

test("a member has no attendance rate when there are no matching events", () => {
  const [row] = buildAttendanceFollowup([{ id: "member", attendanceHistory: [] }], []);
  assert.equal(row.rate, null);
  assert.equal(row.streak, 0);
});

test("the follow-up window ends yesterday and spans four full weeks across year boundaries", () => {
  assert.deepEqual({ ...completedAttendanceRange("2027-01-01", 4) }, { start: "2026-12-04", end: "2026-12-31" });
  assert.deepEqual({ ...completedAttendanceRange("2026-12-20", 12) }, { start: "2026-09-27", end: "2026-12-19" });
});
