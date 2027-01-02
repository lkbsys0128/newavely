import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { attendanceFixture } from "./helpers/attendance-render-fixture.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
const load = appModuleLoader({ mocks: {
  "@/app/actions": {}, "next/link": "a", "next/navigation": {},
  "@/components/language-provider": language, "./language-provider": language,
} });
const { buildOperationsOverview, buildGlobalAppStats } = load("src/lib/app-page-data.ts");
const { getDashboardData } = load("src/lib/supabase/data.ts");
const { DashboardOverview } = load("src/components/dashboard.tsx");

test("home projects embedded present records only, without dropping non-attendees", async () => {
  const queries = {};
  const client = { from(table) {
    const data = {
      attendance_events: [{ id: "w", title: "주일 예배", event_date: "2026-12-06" }],
      groups: [{ id: "g", name: "Group" }],
      members: ["a", "b"].map(id => ({
        id, name: id, group_id: "g", status: "active", email: "", groups: { name: "Group" },
        attendance_records: id === "a" ? [{ event_id: "w", status: "present" }] : [],
      })),
    }[table];
    return queries[table] = {
      data, select(fields) { this.fields = fields; return this; }, order() { return this; },
      eq(...filter) { this.filter = filter; return this; },
    };
  } };
  const { members, groups, attendanceEvents } = await getDashboardData(client, undefined, { compactOverview: true });
  assert.match(queries.members.fields, /attendance_records!attendance_records_member_id_fkey\(event_id, status\)/);
  assert.doesNotMatch(queries.members.fields, /!inner|care_|note|excuse|phone|address|attendance_events/);
  assert.deepEqual(queries.members.filter, ["attendance_records.status", "present"]);
  const stats = buildGlobalAppStats(members, groups, attendanceEvents, "w", undefined, [], "dashboard");
  assert.equal(stats.dashboardMetrics.activeMembers, 2);
  assert.equal(stats.dashboardMetrics.presentMembers, 1);
  assert.equal(stats.groupAttendanceSummary[0].averageWorshipRate, 50);
  assert.equal(stats.groupAttendanceSummary[0].averageGroupMeetingRate, null);
});

test("community overview shows four Sundays and shortcuts without transporting notes or birthdays", () => {
  const fixture = attendanceFixture({ size: 120, weeks: 52 });
  const { members, groups, attendanceEvents } = fixture;
  members[0].customFields.birthdate = "2000-10-15";
  members[1].customFields.test_account = true;
  members[2].email = "merged@merged.local";
  members[3].attendanceHistory[0].note = "private reason";
  const globalStats = buildGlobalAppStats(members, groups, attendanceEvents, undefined, undefined, [], "dashboard", true);
  const calendar = buildGlobalAppStats(members, groups, attendanceEvents, undefined, undefined, [], "calendar");
  const memberStatusMessages = [{ memberId: "m0", memberName: "Sample", message: "Shared update", updatedAt: "2026-12-06T08:00:00Z" }];
  const props = buildOperationsOverview({ ...fixture, globalStats, currentMemberId: "m0", memberStatusMessages });
  assert.equal(props.metrics.totalMembers, 118);
  assert.equal(calendar.dashboardInsights.birthdayMonths[9].members[0].day, 15);
  assert.equal(globalStats.dashboardInsights.birthdayMonths.length, 0);
  assert.equal(props.sundays.length, 4);
  assert.equal(props.unassigned, globalStats.groupPage.unassignedMembers);
  assert.equal(props.care, members.filter(m => m.status === "care").length);
  assert.doesNotMatch(JSON.stringify(props), /birthdayMonths|upcomingBirthdays|Shared update|memberStatusMessages/);
  assert.equal(props.summaries[0].averageGroupMeetingRate, globalStats.groupAttendanceSummary[0].averageGroupMeetingRate);
  assert.equal(props.summaries.at(-1).name, "공동체 리더");
  assert.equal(props.summaries.at(-1).averageWorshipRate, 33);
  const payload = JSON.stringify(props);
  assert.doesNotMatch(payload, /private reason|example.test|2000-10-15|attendanceHistory|careFollowups|customFields|authUserId/);
  assert.ok(payload.length < JSON.stringify(members).length / 10);
  const html = renderToStaticMarkup(createElement(DashboardOverview, props));
  assert.match(html, /id="overview-metrics"/);
  assert.match(html, /eventId=e0-1&amp;groupId=g0/);
  assert.match(html, /communityWeekly/);
  assert.match(html, /communityCare/);
  assert.match(html, /communityUnassigned/);
  assert.doesNotMatch(html, /viewBirthdays|viewUpdates/);
  assert.doesNotMatch(html, /Shared update/);
  assert.doesNotMatch(html, /insight-member-chip|id="birthday-overview"|id="group-summary"|id="member-status-board"/);
});

test("ministry and test identities never change member, role, birthday or attendance statistics", () => {
  const { members, groups, attendanceEvents } = attendanceFixture({ size: 12, weeks: 2 });
  members[0].customFields.ministries = ["찬양팀"];
  const accounts = ["ministry_account", "test_account"].map(flag => ({
    ...members[0], id: flag, present: true, role: "admin", customFields: { [flag]: true, birthdate: "2000-01-01" },
  }));
  const stats = list => buildGlobalAppStats(list, groups, attendanceEvents, attendanceEvents[0].id);
  assert.deepEqual(stats([...members, ...accounts]), stats(members));
});
