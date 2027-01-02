import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as html } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

test("member login returns only to local, fixed member contexts", () => {
  const { spaceReturnPath } = appModuleLoader()("src/lib/member-space.ts");
  for (const v of [
    "/community?kind=prayer",
    "/community?kind=worship",
    "/bulletin?date=2026-12-13#notes",
    "/prayer#notes",
    "/space/notes",
    "/space/notes?kind=reflection",
    "/space/notes?kind=sermon",
    "/community?session=00000000-0000-4000-8000-000000000001",
    "/community?prayer=00000000-0000-4000-8000-000000000001",
    "/community?attendance=00000000-0000-4000-8000-000000000001",
  ])
    assert.equal(spaceReturnPath(v), v);
  for (const invalid of [
    "//other.test",
    "/space?next=other",
    "/space/notes?kind=reflection&next=other",
    "/space/notes?kind=sermon&next=other",
    "/space/notes?kind=sermon&kind=reflection",
    "/audit",
    "https://example.test/",
    "/community%2fother",
    "/community?kind=worship&next=other",
    "/community?prayer=not-a-uuid",
    "/prayer?next=https://example.test/#notes",
    "/prayer#notes/extra",
    "/community?session=00000000-0000-4000-8000-000000000001#check=ABCDEF",
  ])
    assert.equal(spaceReturnPath(invalid), "/");
});

test("My Space has one notes entrance while editors open their matching archive", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const load = appModuleLoader({
    mocks: { "../language-provider": language, "@/components/language-provider": language },
  });
  const { SpacePage } = load("src/components/member-space/pages.tsx");
  const { BulletinNotes } = load("src/components/member-space/notes.tsx");
  const viewer = { account: "a", member: "m" };
  const render = (component, props) => html(renderToStaticMarkup(createElement(component, { viewer, ...props })));
  const home = render(SpacePage, {});
  assert.equal(home('.mx-record-links a[href^="/space/notes"]').length, 1);
  assert.equal(home('.mx-record-links a[href="/space/notes"] strong').text(), "mxAllNotes");
  assert.equal(home(".mx-record-links .lucide-arrow-up-right").length, 0);
  assert.equal(home('a[href="/space/prayers"] strong').text(), "mxPrayers");
  const all = render(SpacePage, { view: "notes" });
  assert.equal(all('.mx-note-history-filters [aria-pressed="true"]').text(), "mxNoteFilterAll");
  assert.equal(all('.collection-heading button[aria-expanded="false"]').length, 2);
  for (const [kind, label] of [["sermon", "mxNotes"], ["reflection", "mxReflection"]]) {
    const href = "/space/notes?kind=" + kind;
    const editor = render(BulletinNotes, { date: "2026-12-27", active: true, prayerId: kind === "reflection" ? "p" : undefined });
    assert.equal(editor(".mx-note-trigger").attr("aria-label"), label);
    assert.equal(editor(".mx-note-panel a").attr("href"), href);
    const archive = render(SpacePage, { view: "notes", noteKind: kind });
    assert.equal(archive("h1").text(), "mxAllNotes");
    assert.equal(archive('.mx-note-history-filters [aria-pressed="true"]').text(),
      kind === "reflection" ? "mxNoteFilterReflection" : "mxNoteFilterSermon");
  }
});

test("the bulletin prayer section starts closed and performs no private read until expanded", () => {
  const load = appModuleLoader({ mocks: {
    "../language-provider": { useLanguage: () => ({ t: key => key }) },
    "./common": { usePrivate: () => assert.fail("a closed board must not fetch prayers") },
  } });
  const { GroupPrayerPanel } = load("src/components/member-space/group-prayers.tsx");
  const actor = { account: "a", member: "m" };
  const render = props => html(renderToStaticMarkup(createElement(GroupPrayerPanel, { actor, ...props })));
  assert.equal(render({ active: false })("details").length, 0);
  const panel = render({ active: true, title: "순모임 기도제목" });
  assert.equal(panel("details:not([open]) > summary").text(), "순모임 기도제목");
  assert.equal(panel("form, .mx-topic").length, 0);
  assert.equal(render({})("summary").text(), "mxGroupBoard");
});

test("the shared prayer archive starts with a closed board and loads only personal entries", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const calls = [];
  const load = appModuleLoader({ mocks: {
    "../language-provider": language, "./language-provider": language,
    "./common": {
      useMutation: () => ({}), Pager: () => null,
      usePrivate: (_, op, args) => {
        calls.push([op, { ...args }]);
        return { data: { counts: { prayer: 1, group: 0 }, items: [
          { session: "s", date: "2026-12-20", body: "personal" },
        ] } };
      },
    },
  } });
  const { SharedPrayerPage } = load("src/components/member-space/prayer-history.tsx");
  const page = html(renderToStaticMarkup(createElement(SharedPrayerPage, { actor: {} })));
  assert.deepEqual(calls, [["my_shared_prayer_history", { kind: "prayer", month: null, offset: 0 }]]);
  assert.equal(page(".mx-history-filters button").length, 2);
  assert.equal(page(".mx-history-filters [aria-pressed=true]").text(), "mxPrayerTab");
  assert.equal(page("details[open]").length, 0);
  assert.equal(page(".mx-prayer-history-excerpt").text(), "personal");
  assert.equal(page(".mx-archive-tools .mx-history-month-trigger").length, 1);
});

test("prayer meeting access never selects another kind or a closed, unconfirmed or revoked session", () => {
  const language = { useLanguage: () => ({ locale: "en", t: key => key }) };
  const active = { date: "2026-12-20", until: "2099-01-01", session: "meeting", kind: "prayer", confirmed: true, board: true };
  const group = { ...active, kind: "group", session: "legacy" };
  const items = [group, ...[{ confirmed: false }, { state: "cancelled" }, { state: "revoked" },
    { sharingClosed: true }, { until: "2000-01-01" }, { until: null }].map((props, i) => ({
    ...active, session: String(i), ...props,
  }))];
  const reads = [];
  const load = appModuleLoader({ mocks: {
    "../language-provider": language, "./language-provider": language,
    "./common": {
      useMutation: () => ({}),
      usePrivate: (_, op, args) => {
        if (op === "sessions") return { data: { items } };
        reads.push([op, args.session]);
        return { data: [{ name: "Other", body: "shared" }, { name: "Me", mine: true, body: null }] };
      },
    },
  } });
  const { SharedSessions } = load("src/components/member-space/gatherings.tsx");
  const render = kind => html(renderToStaticMarkup(createElement(SharedSessions, { actor: {}, kind })));
  assert.equal(render("prayer")("p").text(), "mxNoSessions");
  assert.equal(render("group")(".mx-session-choices button").length, 1);
  assert.deepEqual(reads, []);
  items.push(active);
  const single = render("prayer");
  assert.equal(single(".mx-group-toolbar .mx-primary").length, 1);
  assert.equal(single(".mx-group-byline button:not([data-profile-name][aria-haspopup=dialog])").length, 0);
  assert.equal(single(".mx-body").text(), "shared");
  items.push({ ...active, session: "another" });
  assert.equal(render("prayer")(".mx-session-choices button").length, 2);
  assert.deepEqual(reads, [["board", "meeting"]]);
});

test("attendance history translates built-in events only", () => {
  const load = appModuleLoader();
  const { visitTitle } = load("src/lib/member-space.ts");
  const { spaceKo, spaceEn } = load("src/lib/space-messages.ts");
  for (const [messages, expected] of [
    [spaceKo, ["주일 예배", "순모임", "오늘의 기도회", "특별 모임"]],
    [spaceEn, ["Sunday worship", "Small group", "Prayer meeting", "특별 모임"]],
  ]) {
    assert.deepEqual(["주일 예배", "순모임", null, "특별 모임"].map(title =>
      visitTitle(title, key => messages[key])), expected);
  }
});

test("member API validates the current viewer, rejects stale tabs and never forwards diagnostics", async () => {
  let viewer = "guest";
  let historyInstalled = true;
  let noteFiltersInstalled = true;
  let historyInput;
  const calls = [];
  const supabase = {
    rpc: async (name, args) => {
      calls.push([name, args.op, args.expected_account, args.expected_member]);
      if (args.op === "save") throw new Error("private database detail");
      if (args.op === "filtered_archive") {
        historyInput = args;
        if (!noteFiltersInstalled) return { data: null, error: null };
      }
      if (name === "my_shared_prayer_history") {
        historyInput = args;
        if (!historyInstalled) return { data: null, error: { code: "PGRST202" } };
      }
      return { data: [], error: null };
    },
  };
  const { POST } = appModuleLoader({
    mocks: {
      "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase }) },
      "@/lib/supabase/member-space": { spaceEnabled: true, readViewer: async () => viewer },
      "@/lib/supabase/env": { hasSupabaseEnv: () => true },
    },
  })("src/app/api/member-space/route.ts");
  const send = (op = "archive", site = "same-origin", args = {}) =>
    POST(
      new Request("https://example.test/api/member-space", {
        method: "POST",
        headers: { "content-type": "application/json", "x-newavely": "member", "sec-fetch-site": site },
        body: JSON.stringify({ op, account: "a", member: "m", args }),
      }),
    );
  for (viewer of [
    "guest",
    "pending",
    { account: "other", member: "m" },
    { account: "a", member: "relinked" },
  ]) {
    for (const op of ["archive", "board", "share_for", "reflection", "prayer_attendance_view", "prayer_attendance_self", "my_shared_prayer_history", "filtered_archive"])
      assert.equal((await send(op, "same-origin", { kind: op === "filtered_archive" ? "reflection" : "prayer", query: "", offset: 0, prayer: "00000000-0000-4000-8000-000000000001" })).status, 403);
  }
  viewer = { account: "a", member: "m" };
  assert.equal((await send("archive", "cross-site")).status, 403);
  assert.equal((await send("unlisted")).status, 403);
  assert.equal(calls.length, 0);
  assert.equal((await send()).headers.get("cache-control"), "private, no-store");
  assert.equal((await send("prayers")).status, 200);
  assert.deepEqual(calls, [
    ["my_sermon_notes", "archive", "a", "m"],
    ["my_gatherings", "prayers", "a", "m"],
  ]);
  assert.deepEqual(await (await send("save")).json(), { error: "retry" });
  for (const op of ["reflection", "board", "share_for"]) {
    assert.equal((await send(op)).status, 200);
    assert.deepEqual(calls.at(-1), [op === "reflection" ? "my_sermon_notes" : "my_gatherings", op, "a", "m"]);
  }
  const prayer = "00000000-0000-4000-8000-000000000001";
  const groupPost = { scope: prayer, consent: true, body: "Synthetic topic" };
  for (const invalid of [{ consent:false }, { body:" " }, { revision:prayer }, { member:prayer }, { scope:null }]) {
    assert.equal((await send("group_prayer_share","same-origin",{...groupPost,...invalid})).status,403);
  }
  assert.equal((await send("group_prayer_delete")).status,403);
  assert.equal((await send("group_prayers","same-origin",{group_id:prayer})).status,403);
  assert.equal((await send("group_prayer_share","same-origin",groupPost)).status,200);
  assert.deepEqual(calls.at(-1),["my_group_prayers","group_prayer_share","a","m"]);
  assert.equal((await send("prayer_attendance_mark", "same-origin", { prayer })).status, 403);
  assert.equal((await send("prayer_attendance_find", "same-origin", { prayer, purpose: "other", query: "Name" })).status, 403);
  assert.equal((await send("confirm_prayer", "same-origin", { prayer })).status, 403);
  assert.equal((await send("prayer_attendance_view", "same-origin", { prayer })).status, 200);
  assert.deepEqual(calls.at(-1), ["my_prayer_attendance", "prayer_attendance_view", "a", "m"]);
  assert.equal((await send("prayer_attendance_self", "same-origin", { prayer, member: prayer })).status, 403);
  assert.equal((await send("prayer_attendance_self", "same-origin", { prayer })).status, 200);
  assert.deepEqual(calls.at(-1), ["my_prayer_attendance", "prayer_attendance_self", "a", "m"]);
  assert.equal((await send("prayer_attendance_dates")).status, 403);
  assert.equal((await send("prayer_attendance_dates", "same-origin", { target: "bad" })).status, 403);
  for (const target of [null, prayer]) {
    const result = await send("prayer_attendance_dates", "same-origin", { target });
    assert.equal(result.status, 200);
    assert.equal(result.headers.get("cache-control"), "private, no-store");
    assert.deepEqual(calls.at(-1), ["prayer_attendance_dates", undefined, "a", "m"]);
  }
  for (const args of [{}, { kind: "worship", offset: 0 }, { kind: "group", offset: -1 }, { kind: "prayer", offset: 2147483648 },
    { kind: "prayer", offset: 0, month: "2026-14" }, { kind: "prayer", offset: 0, month: "2026-02\n" }]) {
    const before = calls.length;
    assert.equal((await send("my_shared_prayer_history", "same-origin", args)).status, 403);
    assert.equal(calls.length, before);
  }
  const history = await send("my_shared_prayer_history", "same-origin", { kind: "group", offset: 0, month: "2026-02", target: "someone-else" });
  assert.equal(history.status, 200);
  assert.equal(history.headers.get("cache-control"), "private, no-store");
  assert.deepEqual(calls.at(-1), ["my_shared_prayer_history", undefined, "a", "m"]);
  assert.deepEqual({ ...historyInput }, { expected_account: "a", expected_member: "m", p_kind: "group", p_offset: 0, p_month: "2026-02" });
  historyInstalled = false;
  assert.deepEqual(await (await send("my_shared_prayer_history", "same-origin", { kind: "prayer", offset: 0 })).json(), { state: "legacy" });
  const filtered = { kind: "reflection", month: "2026-02", query: "감사", offset: 0 };
  assert.equal((await send("filtered_archive", "same-origin", { ...filtered, month: "2026-2" })).status, 403);
  assert.equal((await send("filtered_archive", "same-origin", { ...filtered, kind: "prayer" })).status, 403);
  assert.equal((await send("filtered_archive", "same-origin", { ...filtered, query: "x".repeat(151) })).status, 403);
  assert.equal((await send("filtered_archive", "same-origin", { ...filtered, target: "other" })).status, 200);
  assert.deepEqual(JSON.parse(JSON.stringify(historyInput.args)), filtered);
  assert.deepEqual(calls.at(-1), ["my_sermon_notes", "filtered_archive", "a", "m"]);
  noteFiltersInstalled = false;
  assert.deepEqual(await (await send("filtered_archive", "same-origin", filtered)).json(), { state: "legacy", items: [] });
  assert.deepEqual(calls.at(-1), ["my_sermon_notes", "archive", "a", "m"]);
});

test("My Space puts two recent entries before the full archive, without losing records", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const entries = Array.from({ length: 4 }, (_, i) => ({
    edition: "entry-" + i, date: "2026-12-" + (27 - i), title: "Note " + i, prayer: false,
  }));
  const loader = appModuleLoader({ mocks: {
    "../language-provider": language, "./language-provider": language,
    "./common": { usePrivate: () => ({ data: entries }), Pager: () => null },
  } });
  const { Archive } = loader("src/components/member-space/notes.tsx");
  const recent = html(renderToStaticMarkup(createElement(Archive, { actor: {}, recent: true }, createElement("nav", { id: "archive-link" }))));
  assert.equal(recent(".collection-heading h1").text(), "mxRecords");
  assert.equal(recent(".collection-heading").next(".mx-recent-title").length, 1);
  assert.equal(recent(".mx-recent-list .mx-entry").length, 2);
  assert.equal(recent(".mx-recent-list").next("#archive-link").length, 1);
  const complete = html(renderToStaticMarkup(createElement(Archive, { actor: {} })));
  assert.equal(complete(".mx-note-history-list .mx-entry").length, 4);
});
