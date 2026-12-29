import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

const source = readFileSync(new URL("../src/lib/app-page-data.ts", import.meta.url), "utf8");
const fn = source.slice(source.indexOf("export function communitySundays"), source.indexOf("export function buildGlobalAppStats"));
const { communitySundays } = await import("data:text/javascript," + encodeURIComponent(
  ts.transpile(fn, { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 })
));

test("four Pacific Sundays use distinct recorded attendees per event type and never fill a missing week", () => {
  const events = [
    ["a", "2027-01-03", "주일 예배"], ["b", "2027-01-03", "주일 예배"],
    ["c", "2027-01-03", "순모임"], ["d", "2026-12-27", "주일 예배"],
    ["e", "2027-01-10", "주일 예배"], ["f", "2026-12-20", "특별 예배"],
  ].map(([id, eventDate, title]) => ({ id, eventDate, title }));
  const members = [["a", "b", "c", "e", "f"], ["b"]].map(ids => ({
    attendanceHistory: [...ids.map(eventId => ({ eventId, status: "present" })),
      { eventId: "d", status: "excused" }, { eventId: "c", status: "absent" }],
  }));
  for (const day of ["2027-01-03", "2027-01-09"]) {
    assert.deepEqual(communitySundays(members, events, day), [
      { date: "2027-01-03", worship: 2, meeting: 1 },
      { date: "2026-12-27", worship: 0, meeting: null },
      { date: "2026-12-20", worship: null, meeting: null },
      { date: "2026-12-13", worship: null, meeting: null },
    ]);
  }
});
