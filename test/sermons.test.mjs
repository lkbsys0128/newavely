import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { loadTsModule } from "./load-ts-module.mjs";
const { upcomingSunday, emptySermon, sermonReady, sermonInputSchema, applySermon } = loadTsModule("../src/lib/sermons.ts");
const { emptyBulletinContent, validBulletinContent } = loadTsModule("../src/lib/bulletin-content.ts");
const { parseBulletinGeneration, bulletinGenerationInput } = loadTsModule("../src/lib/bulletin-generation.ts");

test("generation keeps each explicit time once and only falls back to unknown on other dates", () => {
  const source = { id: "a", title: "새벽기도", body: "새벽 5시, 새벽 6시", url: "" };
  const event = (time, date = "2026-12-18") => ({ date, time, allDay: false });
  const result = parseBulletinGeneration("announcements", {
    items: [{ sourceIds: [source.id], title: { ko: source.title, en: "Prayer" }, body: { ko: source.body, en: "Morning" },
      events: [event(""), event("05:00"), event("05:00"), event("06:00"), event("", "2026-12-19")] }],
    warnings: [], excludedSourceIds: [],
  }, [source]);
  assert.deepEqual(Array.from(result.events, e => e.schedule.date + "/" + e.schedule.time),
    ["2026-12-18/05:00", "2026-12-18/06:00", "2026-12-19/"]);
});
const { buildBibleLink } = loadTsModule("../src/lib/bible-links.ts");
const { sermonNivReference } = loadTsModule("../src/lib/sermon-scripture.ts");
const { pacificCalendarToday, bulletinCalendarRows, bulletinEventDates, sortBulletinEvents } = loadTsModule("../src/lib/bulletin-calendar.ts");
const { roles } = loadTsModule("../src/lib/rbac.ts");
const { getVisibleNavItems } = loadTsModule("../src/lib/navigation.ts");
const { roleViewSnapshot, canInspectRoleViews } = loadTsModule("../src/lib/role-view.ts");
const plain = value => JSON.parse(JSON.stringify(value));
const sermon = () => ({ id: "11111111-1111-4111-8111-111111111111", version: 2, state: "ready", data: {
  ...emptySermon("2026-12-06"), title: "빛", passage: "이사야 9:1-7", bibleUrl: buildBibleLink(23, 9), manuscript: "원문", introduction: "도입",
  reflections: [{ text: "빛은 우리를 찾아옵니다.", answer: "빛", note: "해설" }], applications: "나누어 봅시다.",
} });

test("the NIV link uses the exact reviewed passage and rejects conflicting chapter selections", () => {
  const matthew = sermonNivReference("마 2:1–12", buildBibleLink(40, 2));
  assert.equal(matthew.reference, "Matthew 2:1–12");
  assert.equal(matthew.href, "https://www.biblegateway.com/passage/?search=Matthew+2%3A1-12&version=NIV");
  assert.equal(sermonNivReference("1 John 4:7", buildBibleLink(62, 4)).reference, "1 John 4:7");
  assert.equal(sermonNivReference("마태복음 2:1–12", buildBibleLink(40, 3)), null);
  assert.equal(sermonNivReference("Matthew 2:12-1"), null);
  assert.equal(sermonNivReference("Matthew 29:1"), null);
});

test("the English sermon uses only the published scripture reference for its NIV source link", async () => {
  const content = emptyBulletinContent();
  content.englishSermon = { title: "A New Life Begins", text: "Original sermon commentary." };
  const scripture = content.sections[0].rows.find(row => row.title === "성경 봉독");
  scripture.body = "마태복음 2:1–12";
  scripture.url = buildBibleLink(40, 2);
  const getModule = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase: {
      rpc: async name => {
        assert.equal(name, "get_public_bulletin");
        return { data: { event_date: "2026-12-27", content } };
      },
    } }) },
  } });
  const { default: Page } = getModule("src/app/bulletin/sermon/[date]/page.tsx");
  const render = async () => load(renderToStaticMarkup(await Page({ params: Promise.resolve({ date: "2026-12-27" }) })));
  const $ = await render();
  const sourceLink = 'a[href^="https://www.biblegateway.com/passage/"]';
  const link = $(sourceLink);
  assert.equal(link.text(), "Read Matthew 2:1–12 (NIV) on Bible Gateway");
  assert.equal(link.attr("href"), sermonNivReference(scripture.body, scripture.url).href);
  assert.ok($("article p").toArray().some(paragraph => $(paragraph).text() === content.englishSermon.text));
  content.sections[0].visible = false;
  assert.equal((await render())(sourceLink).length, 0);
});

test("generated sermon drafts prefer the reviewed reference over the model's reference", () => {
  const output = { title: "Light", text: "Original sermon commentary.", passage: "Matthew 1:1", warnings: [] };
  const source = sermon().data;
  const result = parseBulletinGeneration("sermon", output, [], source);
  assert.equal(result.scriptureEnglish, "Isaiah 9:1–7");
  assert.equal(result.englishSermon.text, output.text);
  const unresolved = parseBulletinGeneration("sermon", output, [], { ...source, bibleUrl: buildBibleLink(23, 10) });
  assert.match(unresolved.warnings[0], /Review the scripture reference for the NIV link/);
});

test("Sunday defaults use Seattle today without advancing Sunday or mutating saved choices", () => {
  for (const [input, output] of [["2026-12-05","2026-12-06"],["2026-12-06","2026-12-06"],["2026-12-07","2026-12-13"],["2026-12-31","2027-01-03"]]) assert.equal(upcomingSunday(input), output);
  assert.equal(pacificCalendarToday(new Date("2026-12-07T06:00:00Z")), "2026-12-06");
  assert.throws(() => upcomingSunday("2026-02-30"));
  const first = emptySermon("2026-12-06"); first.preacher = "초청 목사"; first.date = "2026-12-20";
  assert.equal(emptySermon("2026-12-06").preacher, "이사야 목사");
  assert.equal(first.preacher, "초청 목사"); assert.equal(first.date, "2026-12-20");
});
test("ready material validates sources and never fabricates an absent answer", () => {
  const data = sermon().data; assert.equal(sermonReady(data), true);
  assert.equal(sermonReady({ ...data, manuscript: " " }), false);
  assert.equal(sermonReady({ ...data, reflections: [{ text: "문장", answer: "없는 답", note: "해설" }] }), false);
  assert.equal(sermonInputSchema.safeParse({ ...data, bibleUrl: "http://attacker.example" }).success, false);
});
test("spaced worship headings retain legacy assignments and bind the new passage", () => {
  const original = emptyBulletinContent();
  Object.assign(original.sections[0].rows[1], { title: "경배와찬양", person: "게스트팀" });
  Object.assign(original.sections[0].rows[5], { title: "결단찬양", person: "특송팀" });
  const source = sermon();
  const rows = applySermon(original, source).sections[0].rows;
  assert.equal(rows[1].person, "게스트팀");
  assert.equal(rows[3].title, "성경 봉독");
  assert.equal(rows[3].body, source.data.passage);
  assert.equal(rows[3].url, source.data.bibleUrl);
  assert.equal(rows[5].person, "특송팀");
  assert.equal(rows[5].en.title.value, "Song of Response");
});
test("sermon import updates legacy congregation defaults but keeps a named participant", () => {
  const original = emptyBulletinContent();
  original.sections[0].rows[5].person = "다같이";
  original.sections[0].rows[7].person = "특별 찬양팀";
  const rows = applySermon(original, sermon()).sections[0].rows;
  assert.equal(rows[5].person, "다 함께");
  assert.deepEqual(plain(rows[5].en.person), { source: "다 함께", value: "All Together" });
  assert.equal(rows[7].person, "특별 찬양팀");
});
test("import pins a source revision and preserves unrelated sections and original objects", () => {
  const original = emptyBulletinContent(); original.sections[1].rows.push({ ...original.sections[0].rows[0], title: "수동 광고" });
  original.englishSermon = { title: "Old", text: "Old translation" };
  const result = applySermon(original, sermon());
  assert.equal(result.sections[0].rows.length, 9); assert.equal(result.sections[0].rows[4].body, "빛");
  assert.equal(result.sections[2].rows[1].body, "1. ‘빛’은 우리를 찾아옵니다.");
  assert.equal(result.sermonSource.version, 2); assert.equal(result.englishSermon, undefined);
  assert.deepEqual(plain(result.sections[1]), plain(original.sections[1]));
  assert.equal(original.englishSermon.text, "Old translation"); assert.equal(validBulletinContent(result), true);
});
test("sermon import retains next prayer and bilingual fixed worship labels", () => {
  const original = emptyBulletinContent();
  original.sections[0].rows.push({ ...original.sections[0].rows[0], id: "next-prayer", title: "다음 주 기도", person: "담당자 형제" });
  const result = applySermon(original, sermon());
  assert.equal(result.sections[0].rows.at(-1).person, "담당자 형제");
  assert.equal(result.sections[0].rows[0].en.title.value, "Welcome & Announcements");
  assert.equal(result.sections[0].rows[1].en.person.value, "Newave Worship Team");
});
test("generation preserves bilingual reflection mappings and rejects invalid output", () => {
  const pair = { ko: "빛", en: "Light" };
  const raw = { introduction: pair, points: [{ number: 1, before: "", answer: "Light", after: "comes to us.", note: pair }], applications: "Discuss.", warnings: [] };
  const result = parseBulletinGeneration("sharing", raw, [], sermon().data);
  const row = result.rows[1]; assert.equal(row.body, "1. ‘빛’은 우리를 찾아옵니다.");
  assert.equal(row.en.reflectionNotes.source, JSON.stringify(row.reflectionNotes));
  assert.equal(row.en.reflectionNotes.value[0].text, "1. ‘Light’ comes to us.");
  const invalid = sermon().data;
  invalid.reflections[0].answer = "없는";
  assert.throws(() => parseBulletinGeneration("sharing", raw, [], invalid), /invalid_answer/);
  assert.throws(() => parseBulletinGeneration("sermon", { title: "T", text: "", warnings: [] }));
  assert.equal(bulletinGenerationInput("sharing", sermon(), "2026-12-06", []).manuscript, undefined);
});
test("sharing anchors each translation to the supplied reflection and never guesses a missing blank", () => {
  const source = sermon().data;
  const pair = { ko: "빛", en: "Light" };
  const point = { number: 1, before: "We seek", answer: "God’s light", after: ".", note: pair };
  const parse = points => parseBulletinGeneration("sharing", { introduction: pair, points, applications: "Discuss.", warnings: [] }, [], source);
  const row = parse([point]).rows[1];
  assert.equal(row.en.body.value, "1. We seek ‘God's light’.");
  assert.equal(bulletinGenerationInput("sharing", sermon(), source.date, []).reflections[0].number, 1);
  for (const points of [[], [point, point], [{ ...point, number: 2 }], [{ ...point, note: { ko: "빛", en: " " } }]]) {
    assert.throws(() => parse(points), /invalid_sharing/);
  }
  assert.equal(parse([{ ...point, answer: "‘God’s light’" }]).rows[1].en.body.value, row.en.body.value);
  for (const answer of ["", " ", "bad\nanswer", "‘one’ or ‘two’"]) {
    assert.throws(() => parse([{ ...point, answer }]), /invalid_answer/);
  }
  source.reflections[0].answer = "";
  assert.throws(() => parse([point]), /invalid_answer/);
  assert.equal(parse([{ ...point, before: "Light comes to us.", answer: "", after: "" }]).rows[1].en.body.value, "1. Light comes to us.");
});
test("announcement generation requires complete source coverage and keeps trusted source links", () => {
  const source = { ...emptyBulletinContent().sections[0].rows[0], id: "sheet-0-row-1", url: "https://example.com" };
  const output = { items: [{ sourceIds: [source.id], title: { ko: "행사", en: "Event" }, body: { ko: "12/13", en: "Dec 13" }, events: [{ date: "2026-12-13", time: "16:00", allDay: false }] }], excludedSourceIds: [], warnings: [] };
  const result = parseBulletinGeneration("announcements", output, [source]);
  assert.equal(result.rows[0].url, source.url); assert.equal(result.events[0].schedule.sourceId, source.id);
  const recovered = parseBulletinGeneration("announcements", { items: [], excludedSourceIds: [], warnings: [] }, [source]);
  assert.equal(recovered.rows[0].id, source.id); assert.equal(recovered.warnings.length, 1);
  assert.throws(() => parseBulletinGeneration("announcements", { ...output, items: [...output.items, ...output.items] }, [source]));
  output.items[0].events[0].time = "25:00";
  const partial = parseBulletinGeneration("announcements", output, [source]);
  assert.equal(partial.rows.length, 1); assert.equal(partial.events.length, 0); assert.equal(partial.warnings.length, 1);
});
test("bulletin notices retain multiline details, flag changed fees in either language and recover blank copy", () => {
  const source = { id: "event", title: "신년 사경회", body: "본당 101호, 어른 $20, 학생 $10. 로비 현장 등록", url: "" };
  const ko = "장소  본당 101호\n참가비  어른 $20, 학생 $10\n신청  로비 현장 등록";
  const en = "Venue  Sanctuary Room 101\nFees  Adults $20.00, students $10\nRegister in the lobby.";
  const read = body => parseBulletinGeneration("announcements", { items: [
    { sourceIds: [source.id], title: { ko: source.title, en: "New Year Bible Conference" }, body, events: [] },
  ], warnings: [], excludedSourceIds: [] }, [source]);
  const result = read({ ko, en });
  assert.equal(result.warnings.length, 0);
  assert.equal(result.rows[0].body, ko);
  assert.equal(result.rows[0].en.body.value, en);
  assert.match(read({ ko, en: "Register in the lobby." }).warnings[0], /금액/);
  assert.match(read({ ko: ko.replace("$20", "$25"), en }).warnings[0], /금액/);
  assert.match(read({ ko, en: "" }).warnings[0], /영어/);
  const empty = read({ ko: " ", en });
  assert.equal(empty.rows[0].body, source.body);
  assert.match(empty.warnings[0], /원본/);
});
test("merged announcements never silently discard distinct source links", () => {
  const first = { ...emptyBulletinContent().sections[0].rows[0], id: "a", url: "https://example.com/a" };
  const second = { ...first, id: "b", url: "https://example.com/b" };
  const output = { items: [{ sourceIds: ["a", "b"], title: { ko: "행사", en: "Event" }, body: { ko: "내용", en: "Details" }, events: [] }], excludedSourceIds: [], warnings: [] };
  const preserved = parseBulletinGeneration("announcements", output, [first, second]);
  assert.equal(preserved.rows.length, 2); assert.equal(preserved.rows[1].url, second.url); assert.equal(preserved.warnings.length, 1);
  assert.equal(parseBulletinGeneration("announcements", output, [{ ...first, url: "" }, second]).rows[0].url, second.url);
});
test("explicit stage-direction exclusions account for every source without failing the entire draft", () => {
  const source = { ...emptyBulletinContent().sections[0].rows[0], id: "mc", title: "찬양으로 연결", body: "일어나겠습니다." };
  const result = parseBulletinGeneration("announcements", { items: [], excludedSourceIds: ["mc"], warnings: [] }, [source]);
  assert.equal(result.rows.length, 0); assert.equal(result.excluded[0].title, source.title); assert.equal(result.warnings.length, 0);
  assert.throws(() => parseBulletinGeneration("announcements", { items: [], excludedSourceIds: ["unknown"], warnings: [] }, [source]), /invalid_source/);
  assert.throws(() => parseBulletinGeneration("announcements", { items: [], excludedSourceIds: ["mc", "mc"], warnings: [] }, [source]), /invalid_source/);
});
test("ambiguous clock times cannot silently become overnight calendar events", () => {
  const { hasExplicitAnnouncementTime } = loadTsModule("../src/lib/bulletin-generation.ts");
  assert.equal(hasExplicitAnnouncementTime("12/13 주일 1:30 세례교육", "01:30"), false);
  assert.equal(hasExplicitAnnouncementTime("12/13 주일 1:30 세례교육", "13:30"), false);
  for (const [source, time] of [["오후 4:00 본당", "16:00"], ["오전 10시 예배", "10:00"], ["새벽 5:00", "05:00"], ["4:30 PM", "16:30"], ["16:00", "16:00"]]) assert.equal(hasExplicitAnnouncementTime(source, time), true);
  const source = { ...emptyBulletinContent().sections[0].rows[0], id: "a", title: "교육", body: "12/13 주일 1:30" };
  const result = parseBulletinGeneration("announcements", { items: [{ sourceIds: ["a"], title: { ko: "교육", en: "Class" }, body: { ko: source.body, en: "Class" }, events: [{ date: "2026-12-13", time: "01:30", allDay: false }] }], excludedSourceIds: [], warnings: [] }, [source]);
  assert.equal(result.events[0].schedule.time, ""); assert.equal(result.warnings.length, 1);
});
test("structured calendar avoids source duplicates and sorts all-day, timed, unknown events", () => {
  const content = emptyBulletinContent(); const base = { ...content.sections[0].rows[0], title: "일정", body: "12/13" };
  content.sections[1].rows = [{ ...base, id: "sheet-a" }];
  const event = (id, time, allDay = false) => ({ ...base, id, schedule: { date: "2026-12-13", time, allDay, sourceId: "sheet-a" } });
  content.sections[3].rows = [event("late", "16:00"), event("duplicate", ""), event("early", "09:00"),
    event("all", "", true), { ...event("unknown", ""), title: "별도 모임" }];
  const rows = bulletinCalendarRows(content, "2026-12-06"); assert.equal(rows.length, 4);
  assert.deepEqual(Array.from(sortBulletinEvents(rows), row => row.id), ["all", "early", "late", "unknown"]);
  assert.deepEqual(Array.from(bulletinEventDates(rows[0], "2026-12-06", "2026-12-01")), ["2026-12-13"]);
});
test("role inspector is owner-only and follows navigation for every role, including pending visitors", () => {
  for (const role of roles) {
    assert.equal(canInspectRoleViews("ready", role), role === "owner");
    assert.equal(canInspectRoleViews("onboarding", role), false);
    assert.deepEqual(Array.from(roleViewSnapshot(role).rows.filter(row => row.visible), row => row.href), Array.from(getVisibleNavItems(role), row => row.href));
  }
  for (const role of ["guest", "pending"]) assert.deepEqual(Array.from(roleViewSnapshot(role).rows.filter(row => row.visible), row => row.href), ["/", "/bulletin", "/prayer", "/prayer-request", "/guide", "/links"]);
  assert.equal(roleViewSnapshot("member").rows.find(row => row.href === "/sermons").visible, false);
  assert.equal(roleViewSnapshot("owner").rows.find(row => row.href === "/pastoral").detail, "pastoralOwnerScope");
});
