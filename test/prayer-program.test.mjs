import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("leader suggestions change only one line and expose no directory identifiers", () => {
  const { prayerLeaderDirectory, assignPrayerLeader, visiblePrayerLeaders, findPrayerLeader } = appModuleLoader()("src/lib/prayer-leaders.ts");
  const rows = ["김하늘", "김예시", "김예시", "이소망"].map(name => ({
    name, id: "private", group_name: "private", profile_avatar: { kind: "preset", preset: "heart", extra: "private" },
  }));
  const leaders = prayerLeaderDirectory(rows);
  assert.doesNotMatch(JSON.stringify(leaders), /private/);
  assert.equal(findPrayerLeader("김예시", leaders).avatar, null);
  assert.equal(findPrayerLeader("김하", leaders), undefined);
  const detail = assignPrayerLeader("시작기도 - 김\n릴레이 기도\n마무리 기도", 0, "김하늘");
  assert.equal(detail, "시작기도 - 김하늘\n릴레이 기도\n마무리 기도");
  assert.equal(assignPrayerLeader("김", 0, "김하늘"), "김하늘");
  const visible = visiblePrayerLeaders([{title:"기도", detail}, {title:"찬양", detail:"이소망"}], leaders);
  assert.deepEqual(Array.from(visible, p => p.name), ["김하늘"]);
});

test("leader search finds a given name but only an explicit choice assigns the full name", () => {
  const { searchPrayerLeaders, findPrayerLeader, assignPrayerLeader } = appModuleLoader()("src/lib/prayer-leaders.ts");
  const leaders = ["김하늘", "하늘빛", "Alex Kim"].map(name => ({ name, avatar: {kind: "preset", preset: "default"} }));
  assert.deepEqual(Array.from(searchPrayerLeaders(" 하늘 ", leaders), p => p.name), ["하늘빛", "김하늘"]);
  assert.equal(searchPrayerLeaders("kim", leaders)[0].name, "Alex Kim");
  assert.equal(findPrayerLeader("하늘", leaders), undefined);
  const detail = "릴레이 기도\n마무리 기도";
  const assigned = assignPrayerLeader(detail, 1, "김하늘");
  assert.equal(assigned, detail + " - 김하늘");
  assert.equal(assignPrayerLeader(assigned, 1, ""), detail);
  assert.equal(assignPrayerLeader("기도문을 함께 읽습니다", 1, "김하늘"), "기도문을 함께 읽습니다\n김하늘");
});

test("the editor shows a separate avatar picker for each prayer line", () => {
  const { PrayerLeaderPicker } = appModuleLoader({ mocks: {
    "./language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
  } })("src/components/prayer-leader-picker.tsx");
  const leaders = [{ name: "김하늘", avatar: { kind: "preset", preset: "bible-noah" } }, { name: "이예시", avatar: null }];
  const $ = load(renderToStaticMarkup(createElement(PrayerLeaderPicker, {
    leaders, detail: "시작기도 - 김하늘\n릴레이 기도\n마무리 기도 - 이예시", pending: false,
  })));
  const rows = $(".prayer-leader-slots button");
  assert.equal(rows.length, 3);
  assert.equal(rows.first().children().first().text(), "시작 기도");
  assert.equal(rows.eq(0).find("img").attr("src"), "/avatars/bible/01-noah.webp");
  assert.match(rows.eq(0).text(), /김하늘/);
  assert.match(rows.eq(1).text(), /prayerLeaderAdd/);
  assert.match(rows.eq(2).text(), /prayerLeaderAmbiguous/);
  assert.equal(rows.eq(2).find(".member-avatar").length, 0);
  const freeText = load(renderToStaticMarkup(createElement(PrayerLeaderPicker, {
    leaders, detail: "기도 제목을 함께 읽습니다", pending: false,
  })));
  assert.equal(freeText(".prayer-leader-slots button").text(), "prayerLeaderAdd");
});

test("saved short assignments use the complete directory, never guesses or public profile data", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const app = appModuleLoader({ mocks: {
    "@/components/language-provider": language, "./language-provider": language,
  } });
  const { prayerLeaderDirectory, visiblePrayerLeaders } = app("src/lib/prayer-leaders.ts");
  const { PrayerProgram } = app("src/components/prayer-program.tsx");
  const directory = prayerLeaderDirectory(["김하늘", "장소망", "임소망", "김다솜", "김다솜", "한사랑", "사랑"].map(name =>
    ({ name, profile_avatar: { kind: "preset", preset: "bible-noah" } })));
  const entries = ["시작기도 - 하늘", "릴레이 기도\n마무리 기도 : 소망", "장소망", "통성기도\n마무리 기도 - 다솜",
    "마무리 기도 - 사랑", "하늘", "기도 하늘", "마무리 기도 - 하"].map(detail => ({ title: "기도", detail }));
  const leaders = visiblePrayerLeaders(entries, directory);
  assert.deepEqual(Array.from(leaders, x => x.name), ["김하늘", "장소망", "사랑"]);
  const render = leaders => load(renderToStaticMarkup(createElement(PrayerProgram, { meeting: { entries }, leaders })));
  const $ = render(leaders);
  const rows = $(".prayer-worship-row");
  assert.equal(rows.first().find(".prayer-line").children().first().text(), "시작 기도");
  assert.equal(rows.first().find(".prayer-leader-card small").text(), "시작 기도");
  assert.equal(rows.eq(3).find(".prayer-line").first().text(), "통성 기도");
  assert.equal(rows.first().find(".prayer-leader-name").text(), "김하늘");
  assert.equal(rows.first().find(".prayer-leader-card img").attr("src"), "/avatars/bible/01-noah.webp");
  assert.equal(rows.eq(2).find(".prayer-worship-kind").length, 0);
  assert.equal(rows.eq(2).find(".prayer-line-pair .prayer-leader-name").text(), "장소망");
  for (const i of [1, 3, 5, 6, 7]) assert.equal(rows.eq(i).find(".member-avatar").length, 0);
  const guest = render([]);
  assert.equal(guest(".member-avatar").length, 0);
  assert.equal(guest(".prayer-leader").first().text(), "하늘");
  assert.equal(entries[0].detail, "시작기도 - 하늘");
});

test("the reader puts resolved avatars only in name popovers and keeps free text as text", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const loadApp = appModuleLoader({ mocks: {
    "@/components/language-provider": language, "./language-provider": language,
  } });
  const { PrayerProgram } = loadApp("src/components/prayer-program.tsx");
  const meeting = { entries: [
    {title:"기도", detail:"시작기도 - 김하늘 형제\n이소망\n마무리 기도 - 박예시\n김하늘을 위한 기도"},
    {title:"찬양", detail:"김하늘"},
  ] };
  const leaders = [
    {name:"김하늘", avatar:{kind:"preset",preset:"heart"}},
    {name:"이소망", avatar:{kind:"preset",preset:"default"}},
    {name:"박예시", avatar:null},
  ];
  const $ = load(renderToStaticMarkup(createElement(PrayerProgram, { meeting, leaders })));
  const names = $("span.prayer-leader");
  assert.deepEqual(names.find("button").toArray().map(name => $(name).text()), ["김하늘 형제", "이소망"]);
  assert.equal(names.find("a, button .member-avatar").length, 0);
  assert.equal(names.children(".member-avatar").length, 0);
  assert.equal(names.eq(0).find(".prayer-leader-card .avatar-rose").length, 1);
  assert.equal(names.eq(1).find(".prayer-leader-card .avatar-neutral").length, 1);
  assert.equal(names.eq(2).text(), "박예시");
  assert.equal(names.eq(2).children().length, 0);
  for (const button of names.find("button").toArray()) {
    const card = $(button).siblings('[popover="auto"]');
    assert.ok(card.attr("id"));
    assert.equal($(button).attr("popovertarget"), card.attr("id"));
    assert.equal(card.find("strong").text(), $(button).text());
    assert.equal(card.find("small").text(), $(button).closest(".prayer-line").children().first().text());
  }
  assert.equal($(".prayer-line").eq(3).text(), "김하늘을 위한 기도");
  const guest = load(renderToStaticMarkup(createElement(PrayerProgram, { meeting })));
  assert.equal(guest(".member-avatar").length, 0);
  assert.match(guest(".prayer-line").first().text(), /김하늘 형제/);
});

test("guests see public avatars in their original prayer rows with the published names", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const { PrayerProgram } = appModuleLoader({ mocks: {
    "@/components/language-provider": language, "./language-provider": language,
  } })("src/components/prayer-program.tsx");
  const meeting = { id: "fixture", entries: [
    { title: "묵상/나눔", detail: "본문" },
    { title: "기도", detail: "릴레이 기도\n하늘\n기도 - 소망" },
    { title: "찬양", detail: "찬양 제목" },
  ], leader_avatars: { "1:1": "bible-noah", "2:0": "bible-ruth" } };
  const markup = renderToStaticMarkup(createElement(PrayerProgram, { meeting, viewer: "guest" }));
  const $ = load(markup);
  const rows = $(".prayer-worship-row");
  assert.equal(rows.length, 4);
  assert.equal(rows.eq(1).find(".prayer-sharing-toggle").length, 1);
  const leader = rows.eq(2).find(".prayer-line").eq(1).find(".prayer-leader");
  assert.equal(leader.find("button").text(), "하늘");
  assert.equal(leader.find("[popover] strong").text(), "하늘");
  assert.equal(leader.find("[popover] img").attr("src"), "/avatars/bible/01-noah.webp");
  assert.equal(rows.eq(3).find(".member-avatar").length, 0);
  assert.equal($(".member-avatar").length, 1);
});

test("prayer labels leave the right edge to the leader, while free text keeps the kind", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const { PrayerProgram } = appModuleLoader({ mocks: {
    "@/components/language-provider": language, "./language-provider": language,
  } })("src/components/prayer-program.tsx");
  const meeting = { entries: [
    { title: "기도", detail: "시작기도 - 김예시" },
    { title: "기도", detail: "릴레이 기도\n마무리 기도 - 이소망" },
    { title: "기도", detail: "공동체를 위한 기도" },
    { title: "기도", detail: "시작기도 김하늘\n통성 기도" },
    { title: "시작기도", detail: "김하늘" },
    { title: "통성기도", detail: "" },
  ] };
  const $ = load(renderToStaticMarkup(createElement(PrayerProgram, { meeting })));
  const rows = $(".prayer-worship-row");
  assert.equal(rows.eq(0).find(".prayer-worship-kind").length, 0);
  assert.equal(rows.eq(0).find(".prayer-leader").text(), "김예시");
  assert.equal(rows.eq(1).find(".prayer-worship-kind").length, 0);
  assert.equal(rows.eq(1).find(".prayer-line").eq(1).find(".prayer-leader").text(), "이소망");
  assert.equal(rows.eq(2).find(".prayer-worship-kind").text(), "prayerKind");
  assert.deepEqual(rows.eq(3).find(".prayer-line").toArray().map(el => $(el).text()), ["시작 기도 김하늘", "통성 기도"]);
  assert.equal(rows.eq(4).find("h2").text(), "시작 기도");
  assert.equal(rows.eq(5).find("p").text(), "통성 기도");
});

test("prayer reader uses the bulletin's document header and compact numbered rows", () => {
  const source = read("../src/components/prayer-program.tsx");
  assert.match(source, /web-bulletin-title/);
  assert.match(source, /prayer-worship-kind/);
  assert.match(source, /web-bulletin-sequence/);
  assert.match(source, /<ol className="prayer-worship-list"/);
  assert.match(source, /displayPrayerLabel\(entry.title\)/);
  assert.match(source, /\{entry.detail\}/);
  assert.match(source, /<PrayerEntryLinks entry=\{entry\}/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|prayer-order-heading/);
  const page = read("../src/components/prayer-meeting-page.tsx");
  assert.match(page, /<PageView view="prayer-program">[\s\S]*meeting \? <PrayerProgram meeting=\{meeting\}/);
  assert.match(page, /canEdit && !editorActive/);
  assert.match(page, /savePrayerMeeting/);
});

test("the reflection overlay is available to guest viewers with the attendance overlay still restricted", () => {
  const page = read("../src/components/prayer-meeting-page.tsx");
  assert.match(page, /meeting && viewer &&\s*<BulletinNotes viewer=\{viewer\}/);
  assert.match(page, /meeting && isAdmin && canEdit && typeof viewer === "object" &&\s*<PrayerAttendanceDialog/);
  const overlay = read("../src/components/member-space/notes.tsx");
  assert.match(overlay, /prayerId \? "\/prayer#notes"/);
  assert.match(overlay, /typeof viewer === "string" \? \(\s*<Login viewer=\{viewer\} path=\{path\} note=\{prayerId \? "prayer" : "bulletin"\}/);
});

test("the reader adds one sharing step after reflection without changing the public program", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const { PrayerProgram } = appModuleLoader({ mocks: {
    "@/components/language-provider": language, "./language-provider": language,
  } })("src/components/prayer-program.tsx");
  const meeting = { id: "11111111-1111-4111-8111-111111111110", entries: [
    { title: "묵상/나눔", detail: "본문" }, { title: "찬양", detail: "제목" },
  ] };
  const render = (viewer = { account: "fixture", member: "member" }) =>
    load(renderToStaticMarkup(createElement(PrayerProgram, { meeting, viewer })));
  const $ = render();
  assert.equal($("li").length, 3);
  const sharing = $("li").eq(1);
  assert.equal(sharing.attr("data-kind"), "prayerReflection");
  assert.equal(sharing.find(".web-bulletin-sequence").text(), "02");
  assert.equal(sharing.find(".prayer-worship-kind").text(), "prayerReflection");
  assert.equal(sharing.find(".prayer-sharing-bar .prayer-sharing-tools").length, 1);
  const toggle = sharing.find(".prayer-worship-content button");
  assert.equal(toggle.attr("aria-expanded"), "false");
  assert.equal(toggle.find("strong").text(), "mxPrayerSharing");
  assert.equal($("li").eq(1).find("a").length, 0);
  assert.equal($(".prayer-sharing-panel[hidden]").attr("id"), toggle.attr("aria-controls"));
  assert.equal($(".prayer-sharing-panel").text(), "");
  assert.equal(render("guest")(".prayer-sharing-panel").text(), "");
  assert.equal(meeting.entries.length, 2);
  meeting.entries.splice(1, 0, { title: "기도제목 나눔", detail: "기존 안내" });
  assert.equal(render()("li").length, 3);
  assert.equal(render()("li").eq(1).find(".prayer-worship-kind").text(), "prayerReflection");
  assert.equal(render()("li").eq(1).find("p").text(), "기존 안내");
});

test("inline sharing only loads requests for the matching confirmed session", () => {
  const actor = { account: "fixture", member: "member" };
  const valid = { kind: "prayer", date: "2026-12-16", source: "current", session: "session", confirmed: true,
    state: "closed", board: true, until: "2026-12-23T00:00:00Z" };
  let item;
  const calls = [];
  const { MeetingPrayers } = appModuleLoader({ mocks: {
    "../language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
    "./common": {
      useMutation: () => ({}),
      usePrivate: (_actor, op, args) => {
        calls.push([op, args.session]);
        return { data: op === "sessions" ? { items: [item] } : [
          { name: "Person", body: "private topic", mine: false, revision: "rev-1", avatar: { kind: "preset", preset: "bible-noah" } },
          { name: "Person", body: null, mine: false, revision: null },
        ] };
      },
    },
  } })("src/components/member-space/gatherings.tsx");
  function render(change) {
    item = { ...valid, ...change };
    calls.length = 0;
    return renderToStaticMarkup(createElement(MeetingPrayers, { actor, prayer: valid.source, date: valid.date }));
  }
  for (const change of [{ kind: "group" }, { source: "other" }, { date: "2026-12-09" }, { session: null },
    { confirmed: false, manager: true }, { sharingClosed: true }, { state: "revoked" }, { state: "cancelled" }]) {
    assert.doesNotMatch(render(change), /private topic/);
    assert.deepEqual(calls, [["sessions", undefined]]);
  }
  const $ = load(render({}));
  assert.match($(".mx-body").text(), /private topic/);
  assert.equal($(".mx-topic-list .mx-body").length, 1);
  assert.equal($("details.mx-topic-pending:not([open]) .mx-topic").length, 1);
  assert.equal($(".mx-topic-list button:not([data-profile-name][aria-haspopup=dialog])").length, 0);
  const names = $(".mx-topic-line h2");
  assert.equal(names.first().find(".member-avatar img").attr("src"), "/avatars/bible/01-noah.webp");
  assert.equal(names.last().find(".member-avatar.avatar-neutral").length, 1);
  assert.equal(names.first().text(), "Person");
  assert.deepEqual(calls, [["sessions", undefined], ["board", "session"]]);
});

test("the prayer editor still describes sharing privacy in the selected language", () => {
  const { translate } = appModuleLoader()("src/lib/i18n.ts");
  const item = { kind: "prayer", date: "2026-12-16", source: "current", session: "session",
    confirmed: true, state: "closed", board: true, until: "2026-12-23T00:00:00Z" };
  for (const locale of ["ko", "en"]) {
    const { MeetingPrayers } = appModuleLoader({ mocks: {
      "../language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
      "./common": {
        useMutation: () => ({}),
        usePrivate: (_, op) => ({ data: op === "sessions" ? { items: [item] } : [
          { name: "Person", body: null, mine: true, revision: null },
        ] }),
      },
    } })("src/components/member-space/gatherings.tsx");
    const $ = load(renderToStaticMarkup(createElement(MeetingPrayers, {
      actor: { account: "fixture", member: "member" }, prayer: item.source, date: item.date,
    })));
    const id = $("textarea").attr("aria-describedby");
    assert.ok(id);
    const hint = $(`[id="${id}"]`);
    assert.equal(hint.length, 1);
    assert.equal(hint.attr("lang"), locale);
    assert.equal(hint.text(), translate(locale, "mxPrivacy"));
  }
});

test("prayer attendance overlay is gated by admin role, registered viewer and reading mode", () => {
  const page = read("../src/app/prayer/page.tsx");
  assert.match(page, /isAdmin = canEdit && \["owner", "admin"\]\.includes\(member\?\.role/);
  assert.doesNotMatch(page, /community\?attendance/);
  const reader = read("../src/components/prayer-meeting-page.tsx");
  assert.match(reader, /meeting && isAdmin && canEdit && typeof viewer === "object" &&\s*<PrayerAttendanceDialog/);
});

test("unconfirmed attendance managers see who can record their attendance", () => {
  const base = { date: "2026-12-16", canRecord: true, roster: [] };
  let data;
  const { PrayerAttendance } = appModuleLoader({ mocks: {
    "../language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
    "./common": { usePrivate: () => ({ data }), useMutation: () => ({}) },
  } })("src/components/member-space/prayer-attendance.tsx");
  function render(change) {
    data = { ...base, ...change };
    return renderToStaticMarkup(createElement(PrayerAttendance, {
      actor: { account: "fixture", member: "member" }, prayer: "prayer", inline: true,
    }));
  }
  assert.match(render({}), /mxPrayerAttendanceAskAnother/);
  assert.match(render({ canRecord: false }), /mxPrayerAttendancePending/);
  assert.doesNotMatch(render({ confirmed: true }), /mxPrayerAttendanceAskAnother/);
  assert.match(render({ canSelfRecord: true }), /mxPrayerSelfCheck/);
  assert.doesNotMatch(render({ canSelfRecord: true, cancelled: true }), /mxPrayerSelfCheck/);
  const selfRecorded = render({ confirmed: true, canSelfRecord: true, selfReported: true, roster: [
    { id: "member", name: "Me", selfReported: true }, { id: "other", name: "Another coordinator", selfReported: true },
  ] });
  assert.match(selfRecorded, /mxPrayerSharingNeedsConfirmation/);
  assert.doesNotMatch(selfRecorded, /mxPrayerSelfCheck|Me · mxAddAttendee/);
  assert.match(selfRecorded, /Another coordinator · mxAddAttendee/);
  const pendingAdmin = render({ past: true, confirmed: true, canSelfRecord: true, canConfirmSelf: true, selfReported: true });
  assert.match(pendingAdmin, /mxPrayerSelfConfirm/);
  assert.match(pendingAdmin, /mxPastAttendance/);
  assert.doesNotMatch(pendingAdmin, /mxPrayerSharingNeedsConfirmation/);
  assert.match(render({ confirmed: true, canRemoveSelf: true, roster: [{ id: "member", name: "Me" }] }), /Me · mxPrayerAttendanceRemove/);
  assert.doesNotMatch(render({ confirmed: true, roster: [{ id: "member", name: "Me" }] }), /Me · mxPrayerAttendanceRemove/);
});

test("prayer date supports Korean and English without shifting the date", () => {
  const { formatPrayerDate } = loadTsModule("../src/lib/prayer-meetings.ts");
  assert.equal(formatPrayerDate("2026-09-21"), "2026년 9월 21일 월요일");
  assert.equal(formatPrayerDate("2026-09-21", "en"), "Monday, September 21, 2026");
});

test("reader preserves historical rows, leader names, custom links and score modes", () => {
  const language = { useLanguage: () => ({ locale: "en", t: key => key }) };
  const loadApp = appModuleLoader({ mocks: {
    "@/components/language-provider": language, "./language-provider": language,
  } });
  const { PrayerProgram, PrayerMasthead } = loadApp("src/components/prayer-program.tsx");
  const url = "https://example.org/score.jpg";
  const meeting = { event_date: "2026-12-09", entries: [
    { title: "기도", detail: "릴레이 기도\n마무리 기도 - 김 - 예시" },
    { title: "찬양", detail: "A - B", sourceUrl: url, sourceModes: { [url]: "external" }, sourceLabels: { [url]: "직접 입력" } },
    { title: "묵상/나눔", detail: "시편 23:1-6" },
    { title: "찬양", detail: "C", sourceUrl: url, additionalSourceUrls: ["https://example.org/two.jpg"] },
    { title: "인사", detail: "새 소식 - 안내" },
  ] };
  const $ = load(renderToStaticMarkup(createElement(PrayerProgram, { meeting })));
  assert.deepEqual($(".web-bulletin-sequence").toArray().map(el => $(el).text()), ["01","02","03","04","05"]);
  assert.equal($(".prayer-line").first().text(), "prayerRelay");
  assert.equal($(".prayer-worship-row").first().find(".prayer-worship-kind").length, 0);
  const closingLine = $(".prayer-line-pair");
  assert.equal(closingLine.children().first().text(), "prayerClosing");
  assert.equal(closingLine.children(".prayer-leader").text(), "김 - 예시");
  assert.equal($(".prayer-line").first().find(".prayer-leader").length, 0);
  assert.equal($(".prayer-worship-row").eq(1).find("p").text(), "A - B");
  assert.equal($("a.prayer-source-link").text(), "직접 입력");
  assert.equal($("a.prayer-source-link").attr("href"), url);
  assert.equal($("button.prayer-source-link").length, 1);
  assert.equal($(".prayer-reading, img").length, 0);
  assert.equal($(".prayer-worship-row").last().find("p").text(), "새 소식 - 안내");
  const header = load(renderToStaticMarkup(createElement(PrayerMasthead, { meeting })));
  assert.equal(header("time").attr("datetime"), meeting.event_date);
  assert.equal(header(".wave-line").length, 1);
});
