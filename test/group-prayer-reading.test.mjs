import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as html } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
const load = appModuleLoader({ mocks: {
  "../language-provider": language,
  "./common": { usePrivate: () => assert.fail("A closed dialog must not read group prayers") },
} });
const { groupPrayerReading } = load("src/lib/group-prayer-reading.ts");
const { PrayerReading } = load("src/components/member-space/group-prayer-reader.tsx");
const { GroupPrayerMoment } = load("src/components/member-space/group-prayer-moment.tsx");
const render = (component, props) => html(renderToStaticMarkup(createElement(component, props)));
const actor = { account: "private-account", member: "private-member" };
const topic = id => ({
  id: "private-id-" + id, name: "Member " + id, body: "Prayer " + id,
  avatar: "private-avatar", revision: null, until: "2027-11-09T08:00:00Z",
});
const board = {
  scope: "private-scope", groupName: "private-group", now: "2027-11-07T08:00:00Z",
  items: [topic("A"), topic("B"), topic("C")],
};

test("only other members' unexpired, nonblank topics set the reading and its next expiry", () => {
  const next = { ...topic("B"), until: "2027-11-07T08:00:04.500Z" };
  const reading = groupPrayerReading({ ...board, items: [
    topic("A"),
    { ...topic("own"), revision: "private-revision", until: "2027-11-07T08:00:01Z" },
    { ...topic("unknown"), revision: undefined },
    { ...topic("expired"), until: "2027-11-07T07:59:59Z" },
    { ...topic("boundary"), until: board.now },
    { ...topic("invalid"), until: "unknown" },
    { ...topic("blank"), body: " \n " },
    { ...topic("unnamed"), name: " " },
    next,
  ] });
  assert.deepEqual(reading.items, [topic("A"), next]);
  assert.equal(reading.expiresIn, 4500);
  for (const now of [undefined, "invalid"]) assert.equal(groupPrayerReading({ ...board, now }), null);
});

test("private reads pass response time to the reader without spreading React keys or stale timing", () => {
  const response = { key: JSON.stringify([actor, "group_prayers", {}]), version: 0, data: board, elapsedMs: 1250 };
  const { usePrivate } = appModuleLoader({ mocks: {
    react: { useState: initial => [initial === undefined ? response : initial, () => {}], useEffect: () => {} },
    "../language-provider": language, "../google-sign-in": {}, "../wave-line": {}, "@/components/page-help-button": {},
  } })("src/components/member-space/common.tsx");
  const current = usePrivate(actor, "group_prayers");
  assert.equal(current.data, board);
  assert.equal(current.elapsedMs, 1250);
  assert.equal("key" in current, false);
  const switched = usePrivate({ ...actor, member: "other" }, "group_prayers");
  assert.equal(switched.data, undefined);
  assert.equal(switched.elapsedMs, undefined);
});

test("delay in transit cannot expose an expired topic or extend the next deadline", () => {
  const expiring = { ...topic("A"), until: "2027-11-07T08:00:00.600Z" };
  const later = { ...topic("B"), until: "2027-11-07T08:00:04.500Z" };
  const data = { ...board, items: [expiring, later] };
  assert.equal(groupPrayerReading(data, 100).expiresIn, 500);
  assert.deepEqual(groupPrayerReading(data, 600).items, [later]);
  assert.equal(groupPrayerReading(data, 1250).expiresIn, 3250);
  assert.equal(groupPrayerReading(data, 4500).items.length, 0);
  assert.equal(groupPrayerReading(data, 4500).expiresIn, Infinity);
});

test("the first topic advances at Pacific midnight on both the 23- and 25-hour days", () => {
  const first = now => groupPrayerReading({ ...board, now }).first;
  for (const [start, end] of [
    ["2027-03-14T08:00:00Z", "2027-03-15T07:00:00Z"],
    ["2027-11-07T07:00:00Z", "2027-11-08T08:00:00Z"],
  ]) {
    const before = time => new Date(Date.parse(time) - 1).toISOString();
    assert.equal(first(start), (first(before(start)) + 1) % board.items.length);
    assert.equal(first(before(end)), first(start));
    assert.equal(first(end), (first(start) + 1) % board.items.length);
  }
});

test("unassigned members and assigned groups without eligible topics get distinct fallbacks", () => {
  const unassigned = groupPrayerReading({ ...board, scope: undefined });
  const empty = groupPrayerReading({ ...board, items: [] });
  assert.equal(unassigned, null);
  assert.equal(empty.expiresIn, Infinity);
  for (const [reading, title, body] of [
    [unassigned, "mxNoGroup", "mxPrayForCommunity"],
    [empty, "mxPrayEmpty", "mxPrayForGroup"],
  ]) {
    const $ = render(PrayerReading, { reading });
    assert.equal($("article h3").text(), title);
    assert.equal($("article p").text(), body);
    assert.equal($("time, button").length, 0);
  }
});

test("the closed invitation mounts no private reader or topic", () => {
  const $ = render(GroupPrayerMoment, { actor });
  const trigger = $('button[aria-haspopup="dialog"]');
  assert.equal(trigger.length, 1);
  assert.equal(trigger.attr("aria-controls"), $("dialog").attr("id"));
  assert.equal($("dialog[open], article").length, 0);
  assert.doesNotMatch($.html(), /private-/);
});

test("opening uses the actor's group board and hides stale topics during refresh or invalid server time", () => {
  let response = { data: board, refreshing: false };
  const open = appModuleLoader({ mocks: {
    "./group-prayer-reader": { PrayerWindow: ({ children }) => children, PrayerReading },
    "./common": {
      usePrivate(viewer, resource) {
        assert.equal(viewer, actor);
        assert.equal(resource, "group_prayers");
        return { ...response, reload: () => {} };
      },
      Status: ({ error }) => error || "loading",
    },
  } });
  const { GroupPrayerMoment: OpenMoment } = open("src/components/member-space/group-prayer-moment.tsx");
  assert.equal(render(OpenMoment, { actor })("article").length, 1);
  response = { data: { ...board, items: [{ ...topic("A"), until: "2027-11-07T08:00:00.600Z" }] },
    refreshing: false, elapsedMs: 1250 };
  assert.equal(render(OpenMoment, { actor })("article h3").text(), "mxPrayEmpty");
  response = { data: board, refreshing: true };
  assert.equal(render(OpenMoment, { actor })("body").text(), "loading");
  response = { data: { ...board, now: "invalid" }, refreshing: false };
  assert.equal(render(OpenMoment, { actor })("body").text(), "mxUnavailable");
});

test("the reader renders only the selected topic and its expiry, without metadata or participation counts", () => {
  const reading = groupPrayerReading(board);
  const current = reading.items[reading.first];
  const $ = render(PrayerReading, { reading, refresh: () => {} });
  assert.equal($("article").length, 1);
  assert.equal($("article h3").text(), current.name);
  assert.equal($("article p").text(), current.body);
  assert.equal($("article time").attr("datetime"), current.until);
  for (const other of reading.items.filter(item => item !== current)) {
    assert.ok(!$.html().includes(other.name));
    assert.ok(!$.html().includes(other.body));
  }
  assert.doesNotMatch($.html(), /private-/);
  assert.equal($("button").length, 3);
  assert.equal($('button[aria-label="mxRefresh"]').length, 1);
  assert.equal($("button").text(), "mxPrayPreviousmxPrayNext");
  $("time").remove();
  assert.doesNotMatch($("body").text(), /\d/);
  const single = render(PrayerReading, { reading: groupPrayerReading({ ...board, items: [current] }) });
  assert.equal(single("button").length, 0);
});
