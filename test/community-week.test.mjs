import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { communitySundays } = appModuleLoader({ mocks: {
  "@/app/actions": {}, "next/link": "a", "next/navigation": {},
} })("src/lib/app-page-data.ts");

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
    assert.deepEqual(structuredClone(communitySundays(members, events, day)), [
      { date: "2027-01-03", worship: 2, meeting: 1 },
      { date: "2026-12-27", worship: 0, meeting: null },
      { date: "2026-12-20", worship: null, meeting: null },
      { date: "2026-12-13", worship: null, meeting: null },
    ]);
  }
});

test("weekly overview limits reads to permitted sections and rejects partial counts", async () => {
  const reads = [];
  let nav = { role: "staff", items: [{ href: "/worship", worshipTeams: ["music"] }] };
  let count = 2;
  let advertisementsConfirmed = true;
  const supabase = {
    from(table) {
      reads.push(table);
      return {
        select(fields) { assert.equal(fields, "status"); return this; },
        neq(field, value) { assert.equal(field, "status"); assert.equal(value, "archived"); return this; },
        limit() { return { data: [{ status: "week_1" }, { status: "new" }], count }; },
      };
    },
    rpc(name, args) {
      reads.push(name);
      return { data: { day: args.p_day, advertisementsConfirmed, tasks: { ads: { state: "done" }, sermon: { state: "review" } } } };
    },
  };
  const { readWeeklyOverview } = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase }) },
    "@/lib/supabase/render-navigation": { getRenderNavigation: async () => nav },
    "@/lib/bulletin-calendar": { pacificCalendarToday: () => "2026-12-29" },
    "@/lib/sermons": { upcomingSunday: () => "2027-01-03" },
  } })("src/app/operations/overview/weekly.ts");
  assert.equal((await readWeeklyOverview()).service, null);
  assert.deepEqual(reads, []);
  nav = { role: "welcome", items: [{ href: "/new-family" }] };
  const { applicants } = await readWeeklyOverview();
  assert.equal(applicants.fresh, 1);
  assert.equal(applicants.attending, 1);
  assert.deepEqual(reads, ["new_family_applicants"]);
  count = 3;
  assert.equal((await readWeeklyOverview()).applicants, null);
  nav = { role: "leader", items: [{ href: "/worship" }] };
  const { service } = await readWeeklyOverview();
  assert.equal(service.day, "2027-01-03");
  assert.equal(service.done, 1);
  assert.equal(service.review, 1);
  assert.equal(service.total, 7);
  assert.equal(reads.at(-1), "worship_week");
  advertisementsConfirmed = false;
  const pending = (await readWeeklyOverview()).service;
  assert.equal(pending.done, 0);
  assert.equal(pending.review, 2);
});
