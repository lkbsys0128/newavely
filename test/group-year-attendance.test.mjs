import { test } from "node:test";
import assert from "node:assert/strict";
import { buildYearAttendance, compareIndividualYearAttendance, compareYearAttendance, validYearAttendanceRange, yearAttendanceRange, yearAttendanceRate, yearGroupAttendanceAverages } from "../src/lib/group-years.ts";

const range = { start: "2026-12-01", end: "2026-12-27" };
const record = (memberId, date, title, status = "present") => ({ memberId, date, title, status });
const measure = () => buildYearAttendance(["a", "b", "c"], [
  record("a", "2026-12-06", "주일 예배"),
  record("a", "2026-12-06", "순모임"),
  record("a", "2026-12-06", "순모임"),
  record("a", "2026-12-13", "순모임"),
  record("b", "2026-12-13", "주일 예배"),
  record("b", "2026-12-20", "주일 예배", "absent"),
  record("c", "2026-12-20", "순모임", "excused"),
  record("a", "2026-12-27", "기도회"),
  record("a", "2026-12-21", "주일 예배"),
  record("a", "2027-01-03", "주일 예배"),
  record("other", "2026-12-27", "순모임"),
], range);

test("weekly worship OR meeting counts once, other events and out-of-range records are excluded", () => {
  const result = measure();
  assert.equal(result.weeks, 3);
  assert.deepEqual(result.present, { a: 2, b: 1, c: 0 });
  assert.equal(yearAttendanceRate(result, "a"), 67);
  assert.equal(yearAttendanceRate(result, "b"), 33);
  assert.equal(yearAttendanceRate(result, "c"), 0);
  assert.equal(yearAttendanceRate(result, "other"), null);
  assert.equal(yearAttendanceRate(buildYearAttendance(["a"], [], range), "a"), null);
});

test("rate order changes a view only, keeps leaders first and missing rates last", () => {
  const source = Object.freeze([
    { id: "c", duty: "member", group: "X" },
    { id: "a", duty: "member", group: "X" },
    { id: "other", duty: "member", group: "X" },
    { id: "leader", duty: "staff", group: "X" },
    { id: "b", duty: "member", group: "X" },
  ]);
  const order = sort => [...source].sort((a, b) => compareYearAttendance(a, b, measure(), sort)).map(row => row.id);
  assert.deepEqual(order("high"), ["leader", "a", "b", "c", "other"]);
  assert.deepEqual(order("low"), ["leader", "c", "b", "a", "other"]);
  assert.deepEqual(order("default"), ["leader", "c", "a", "other", "b"]);
  assert.deepEqual(source.map(row => row.id), ["c", "a", "other", "leader", "b"]);
});

test("period validation uses real calendar dates, inclusive boundaries and no future dates", () => {
  assert.deepEqual(yearAttendanceRange(4, "2026-12-27"), { start: "2026-11-30", end: "2026-12-27" });
  assert.equal(validYearAttendanceRange(range, "2026-12-29"), true);
  assert.equal(validYearAttendanceRange({ start: "2026-02-30", end: "2026-12-27" }, "2026-12-29"), false);
  assert.equal(validYearAttendanceRange({ start: "2026-12-28", end: "2026-12-27" }, "2026-12-29"), false);
  assert.equal(validYearAttendanceRange({ start: "2026-12-01", end: "2027-01-01" }, "2026-12-29"), false);
  assert.equal(validYearAttendanceRange({ start: "2025-01-01", end: "2026-12-27" }, "2026-12-29"), false);
});

test("all candidates sort by their own rates across groups without leadership priority", () => {
  const rows = Object.freeze([
    { id: "b", duty: "staff", group: "X" },
    { id: "c", duty: "hold", group: "" },
    { id: "a", duty: "member", group: "Y" },
    { id: "other", duty: "staff", group: "Z" },
  ]);
  const attendance = measure();
  const order = sort => [...rows].sort((a, b) => compareIndividualYearAttendance(a.id, b.id, attendance, sort)).map(row => row.id);
  assert.deepEqual(order("high"), ["a", "b", "c", "other"]);
  assert.deepEqual(order("low"), ["c", "b", "a", "other"]);
  assert.deepEqual(order("default"), ["b", "c", "a", "other"]);
  assert.deepEqual(rows.map(row => row.group), ["X", "", "Y", "Z"]);
});

test("group average uses raw attended weeks, counts leaders and recomputes after a draft move", () => {
  const draft = { names: ["X", "Y", "Empty"], rows: [
    { id: "a", group: "X", duty: "staff" },
    { id: "c", group: "X", duty: "member" },
    { id: "b", group: "Y", duty: "assistant" },
    { id: "other", group: "X", duty: "hold" },
    { id: "pool", group: "", duty: "member" },
  ] };
  const attendance = measure();
  assert.deepEqual(yearGroupAttendanceAverages(draft, attendance), [
    { name: "X", count: 2, known: 2, rate: 33 }, // 2/6, not (67% + 0%)/2 rounded to 34%
    { name: "Y", count: 1, known: 1, rate: 33 },
    { name: "Empty", count: 0, known: 0, rate: null },
  ]);
  const moved = { ...draft, rows: draft.rows.map(row => row.id === "a" ? { ...row, group: "Y" } : row) };
  assert.deepEqual(yearGroupAttendanceAverages(moved, attendance).map(group => group.rate), [0, 50, null]);
  const changed = { ...draft, rows: [...draft.rows, { id: "new", duty: "member", group: "Y" }] };
  assert.equal(yearGroupAttendanceAverages(changed, attendance)[1].rate, null);
  assert.equal(yearGroupAttendanceAverages(changed, attendance)[1].known, 1);
  assert.ok(yearGroupAttendanceAverages(draft, { ...attendance, weeks: 0 }).every(group => group.rate === null));
});
