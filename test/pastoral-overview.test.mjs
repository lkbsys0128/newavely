import assert from "node:assert/strict";
import test from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { createClient } from "@supabase/supabase-js";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const { pastoralLists, prayerWeek } = load("src/lib/pastoral-overview.ts");
const { overviewData } = load("src/app/pastoral/overview-data.ts");
const today = "2026-12-27";
const mark = (event_date, status) => ({ status, attendance_events: { event_date } });
const person = (name, records, fields = {}) => ({
  id: name, name, status: "active", group_id: "a", groups: { name: "Grace" }, attendance_records: records, ...fields,
});

test("care separates repeated, explicit Sunday absences from missing check-ins", () => {
  const history = [mark("2026-11-08", "present")];
  const absences = [mark("2026-12-06", "absent"), mark("2026-12-13", "absent")];
  const lists = pastoralLists([
    person("recorded", [mark("2026-12-06", "present"), mark("2026-12-13", "present")]),
    person("missing", history),
    person("different group", history, { group_id: "b" }),
    person("no history", []),
    person("recent arrival", [mark("2026-12-13", "present")]),
    person("care", absences, { status: "care" }),
    person("excused", [...absences, mark("2026-12-13", "excused")]),
    person("duplicate", [...absences, mark("2026-12-06", "present")]),
    person("outside", [absences[0], absences[0], mark(today, "absent"), mark("2026-11-01", "absent")]),
    person("hidden group", absences, { groups: { name: "공동체 리더" } }),
    person("unassigned new", absences, { status: "new", group_id: null, groups: null }),
  ], today);
  assert.deepEqual(Array.from(lists.absent, row => row.id), ["care"]);
  assert.deepEqual(Array.from(lists.care, row => row.id), ["care"]);
  assert.deepEqual(Array.from(lists.unknown, row => row.id), ["missing"]);
  assert.deepEqual(Array.from(lists.unknown[0].dates), ["2026-12-06", "2026-12-13"]);
});

test("seven Seattle days include local midnight and indicate truncated inbox results", () => {
  const week = prayerWeek(["2026-12-21T07:59:59Z", "2026-12-21T08:00:00Z", "2026-12-28T07:59:59Z"]
    .map(received_at => ({ received_at })), today);
  assert.deepEqual(Array.from(week.days, day => day.count), [1,0,0,0,0,0,1]);
  assert.equal(week.total, 2);
  assert.equal(week.capped, false);
  assert.equal(prayerWeek(Array(21).fill({ received_at: "2026-12-27T12:00:00Z" }), today).capped, true);
});

async function read(role, access, fail = false, contacts = [{ name: "secret", status: "needed", phone: "secret" }]) {
  const calls = new Map();
  const db = createClient("https://local.example.test", "fixture", {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { fetch: async url => {
      const { pathname, searchParams } = new URL(url);
      const endpoint = pathname.split("/").at(-1);
      calls.set(endpoint, searchParams);
      if (endpoint === "read_weekly_announcements") return Response.json({ approved: false, rows: ["secret"] });
      if (fail) return Response.json({ code: "42501", message: "secret" }, { status: 403 });
      if (endpoint === "groups") return Response.json([{ id: "a" }]);
      if (endpoint === "members") return Response.json([person("Grace", [], { status: "care" })], {
        headers: { "Content-Range": "0-0/1" },
      });
      if (endpoint === "pastoral_followups") return Response.json(contacts);
      return Response.json([{ received_at: "2026-12-27T12:00:00Z", requester_name: "secret", message: "secret" }]);
    } },
  });
  const data = await overviewData(db, { role, access, inboxMember: "viewer" }, today, today);
  assert.doesNotMatch(JSON.stringify(data), /secret|attendance_records/);
  return { calls, data };
}

test("a pastoral grant alone reads only assigned contacts, not raw attendance or team requests", async () => {
  for (const role of ["member","assistant","welcome"]) {
    const { calls, data } = await read(role, ["pastoral"]);
    assert.deepEqual([...calls.keys()].sort(), ["pastoral_followups", "read_weekly_announcements"]);
    assert.equal(data.contacts.needed, 1);
    assert.equal(data.week, undefined);
    assert.equal(data.lists, undefined);
  }
});

test("assigned contacts show the total before its subset, without guessing unique people", async () => {
  const { translate } = load("src/lib/i18n.ts");
  const renderer = locale => {
    const { PastoralOverview } = appModuleLoader({ mocks: {
      "@/components/language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
    } })("src/app/pastoral/pastoral-overview.tsx");
    return data => renderToStaticMarkup(createElement(PastoralOverview, {
      day: today, adsHref: "/worship/announcements", data,
    })).replace(/<[^>]+>/g, "");
  };
  const korean = renderer("ko");
  const english = renderer("en");
  const one = { name: "secret", status: "needed" };
  const two = { name: "secret2", status: "contacted" };
  for (const [rows, ko, en] of [
    [[], "전체 0명 · 연락 필요 0명", "Total: 0 · To contact: 0"],
    [[one], "전체 1명 · 연락 필요 1명", "Total: 1 · To contact: 1"],
    [[one, two], "전체 2명 · 연락 필요 1명", "Total: 2 · To contact: 1"],
    [[one, one], "전체 2건 · 연락 필요 2건", "Records: 2 · To contact: 2"],
    [Array(50).fill(two), "최근 50건 · 연락 필요 0건", "Latest 50 records · To contact: 0"],
  ]) {
    const { data } = await read("member", ["pastoral"], false, rows);
    assert.ok(korean(data).includes(ko), ko);
    assert.ok(english(data).includes(en), en);
  }
});

test("staff are limited to led groups and the team RPC selects timestamps only", async () => {
  const { calls, data } = await read("staff", ["pastoral","prayerTeam"]);
  assert.equal(calls.get("groups").get("leader_member_id"), "eq.viewer");
  const members = calls.get("members");
  assert.equal(members.get("group_id"), "in.(a)");
  assert.equal(members.get("attendance_records.attendance_events.title"), "eq.주일 예배");
  assert.deepEqual(members.getAll("attendance_records.attendance_events.event_date"), ["gte.2026-10-04","lte.2026-12-26"]);
  assert.doesNotMatch(members.get("select"), /phone|email|custom_fields|note/);
  assert.equal(data.lists.care.length, 1);
  assert.equal(calls.get("read_prayer_team_requests").get("select"), "received_at");
  assert.equal(data.week.total, 1);
  const owner = await read("owner", []);
  assert.equal(owner.data.contacts, undefined);
  assert.equal(owner.data.week.total, 1);
  assert.equal(owner.calls.has("pastoral_followups"), false);
});

test("denied reads are unavailable, not zeroes, without blocking announcements", async () => {
  const { data } = await read("admin", ["pastoral","prayerTeam"], true);
  assert.equal(data.approved, false);
  assert.equal(data.lists, null);
  assert.equal(data.week, null);
  assert.equal(data.contacts, null);
});
