import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { loadTsModule } from "./load-ts-module.mjs";

const { formatBulletinTime, bulletinEnglishSermonUrl, bulletinNextPrayerPerson, bulletinReaderSections } = loadTsModule("../src/lib/bulletin-content.ts");

test("discussion omits the promoted English sermon without changing editable source content", () => {
  const url = "https://newavely.com/bulletin/sermon/2026-12-06";
  const english = { ...row("english", ""), title: " English Sermon ", url };
  const reflection = { ...row("reflection", ""), title: "묵상하기" };
  const section = { title: "말씀노트", visible: true, rows: [reflection, english] };
  const content = { time: "14:00", sections: [section] };
  const original = structuredClone(content);
  assert.deepEqual(bulletinReaderSections(content)[0].rows, [reflection]);
  assert.equal(bulletinEnglishSermonUrl(content), url);
  assert.deepEqual(content, original);
  assert.deepEqual(bulletinReaderSections({ ...content, sections: [{ ...section, rows: [english] }] }), []);
  assert.deepEqual(bulletinReaderSections({ ...content, sections: [{ ...section, visible: false }] }), []);
  assert.equal(bulletinReaderSections({ ...content, sections: [{ ...section, title: "광고" }] })[0].rows.length, 2);
  const invalid = { ...english, url: "javascript:alert(1)" };
  assert.deepEqual(bulletinReaderSections({ ...content, sections: [{ ...section, rows: [invalid] }] })[0].rows, [invalid]);
  const component = readFileSync(new URL("../src/components/web-bulletin.tsx", import.meta.url), "utf8");
  assert.ok(component.includes("const sections = bulletinReaderSections(content)"));
});
const { announcementCalendarRows, mergeAnnouncementCalendar } = loadTsModule("../src/lib/bulletin-announcements.ts");
const row = (id, body) => ({ id, body, title: "일정", person: "", url: "", image: "", standing: false });

test("prayer names stay plain text for members and editors without disabling other worship profiles", () => {
  for (const locale of ["ko", "en"]) {
    const getModule = appModuleLoader({ mocks: {
      "./language-provider": { useLanguage: () => ({ t: key => key, locale }), LanguageToggle: () => null },
      "./member-space/notes": { BulletinNotes: () => null },
      "./tab-transition": { TabTransition: ({ children }) => children },
    } });
    const { WebBulletinDocument } = getModule("src/components/web-bulletin.tsx");
    for (const canEditPrayer of [false, true]) {
      const content = { time: "14:00", sections: [{ title: "예배 순서", visible: true, rows: [
        { ...row("prayer", ""), title: canEditPrayer ? "대표 기도" : "기도", person: "이예시 형제" },
        { ...row("sermon", ""), title: "말씀", person: "김예시 목사" },
        { ...row("next", ""), title: "다음 주 기도", person: "박예시 자매" },
      ] }] };
      const $ = load(renderToStaticMarkup(createElement(WebBulletinDocument, {
        title: "주일 주보", date: "2026-12-27", content, canEditPrayer, viewer: { account: "preview", member: "synthetic" },
      })));
      const people = $(".web-bulletin-worship .web-bulletin-person");
      assert.equal(people.first().html(), "이예시 형제");
      assert.equal($(".web-bulletin-next-prayer span").last().html(), "박예시 자매");
      assert.equal(people.eq(1).find("button[data-profile-name]").text(), "김예시 목사");
    }
  }
});

test("the bulletin displays the localized passage and sermon title only in their worship rows", () => {
  for (const locale of ["ko", "en"]) {
    const getModule = appModuleLoader({ mocks: {
      "./language-provider": { useLanguage: () => ({ t: key => key, locale }), LanguageToggle: () => null },
      "./member-space/notes": { BulletinNotes: () => null },
      "./tab-transition": { TabTransition: ({ children }) => children },
    } });
    const { WebBulletinDocument } = getModule("src/components/web-bulletin.tsx");
    const { buildBibleLink } = getModule("src/lib/bible-links.ts");
    const { withWorshipLabels } = getModule("src/lib/bulletin-content.ts");
    const passage = "마태복음 2:1–12";
    const sermon = "시작되는 새로운 삶";
    const scripture = withWorshipLabels({ ...row("scripture", passage), title: "성경봉독", url: buildBibleLink(40, 2),
      en: { body: { source: passage, value: "Matthew 2:1–12" } } });
    const message = withWorshipLabels({ ...row("sermon", sermon), title: "말씀", en: { body: { source: sermon, value: "A New Life Begins" } } });
    const content = { time: "14:00", sections: [{ title: "예배 순서", visible: true, rows: [scripture, message] }] };
    const $ = load(renderToStaticMarkup(createElement(WebBulletinDocument, { title: "주일 주보", date: "2026-12-27", content })));
    const rows = $(".web-bulletin-worship .web-bulletin-order");
    assert.equal(rows.length, 2);
    assert.equal(rows.eq(0).find("h4").text(), locale === "ko" ? "01성경봉독" : "01Scripture Reading");
    assert.equal(rows.eq(0).find(".web-bulletin-scripture p").text(), locale === "ko" ? passage : "Matthew 2:1–12");
    assert.equal(rows.eq(0).find(".web-bulletin-scripture a").attr("href"), scripture.url);
    assert.equal(rows.eq(1).find(".web-bulletin-sermon-title").text(), locale === "ko" ? sermon : "A New Life Begins");
    assert.equal($(".web-bulletin-worship").text().includes("bulletinMessage"), false);
    assert.equal($(".web-bulletin-sermon-title").length, 1);
    assert.equal($(".web-bulletin-scripture").length, 1);
  }
});

test("opening praise starts collapsed only when it has songs, in either language", () => {
  for (const locale of ["ko", "en"]) {
    const app = appModuleLoader({ globals: { crypto }, mocks: {
      "./language-provider": { useLanguage: () => ({ t: key => key, locale }), LanguageToggle: () => null },
      "./member-space/notes": { BulletinNotes: () => null },
      "./tab-transition": { TabTransition: ({ children }) => children },
    } });
    const { WebBulletinDocument } = app("src/components/web-bulletin.tsx");
    const { emptyBulletinContent } = app("src/lib/bulletin-content.ts");
    const content = emptyBulletinContent();
    const praise = content.sections[0].rows[1];
    const render = () => load(renderToStaticMarkup(createElement(WebBulletinDocument, {
      title: "주일 주보", date: "2026-12-27", content,
    })));
    praise.body = "  ";
    assert.equal(render()(".web-bulletin-worship details").length, 0);
    praise.body = "첫 곡\n다음 곡\n첫 곡";
    praise.en.body = { source: praise.body, value: "First\nNext\nFirst" };
    content.sections[0].rows[5].body = "Response";
    content.sections[0].rows[7].body = "Sending";
    const $ = render();
    const toggle = $(".web-bulletin-worship details");
    assert.equal(toggle.length, 1);
    assert.equal(toggle.is("[open]"), false);
    assert.equal(toggle.find("summary .web-bulletin-sequence").text(), "02");
    assert.equal(toggle.find("summary .web-bulletin-standing").text(), "*");
    assert.equal(toggle.find('summary .web-bulletin-standing[role="img"]').attr("aria-label"), "bulletinStand");
    assert.equal(toggle.find("summary .web-bulletin-person").text(), locale === "ko" ? "뉴웨이브 찬양팀" : "Newave Worship Team");
    assert.equal(toggle.find(".web-bulletin-row-content p").text(), locale === "ko" ? praise.body : praise.en.body.value);
    assert.equal($(".web-bulletin-worship div.web-bulletin-order p").text(), "ResponseSending");
  }
});

test("English sermon shortcut uses only this bulletin's visible safe link", () => {
  const url = "https://newavely.com/bulletin/sermon/2026-12-06";
  const section = { title: "말씀노트", visible: true, rows: [{ ...row("english", ""), title: "English Sermon", url }] };
  const content = { time: "14:00", sections: [section] };
  assert.equal(bulletinEnglishSermonUrl(content), url);
  assert.equal(bulletinEnglishSermonUrl({ ...content, sections: [] }), "");
  assert.equal(bulletinEnglishSermonUrl({ ...content, sections: [{ ...section, visible: false }] }), "");
  for (const unsafe of ["", "javascript:alert(1)", "https://user:secret@example.com/"]) {
    assert.equal(bulletinEnglishSermonUrl({ ...content, sections: [{ ...section, rows: [{ ...section.rows[0], url: unsafe }] }] }), "");
  }
  const component = readFileSync(new URL("../src/components/web-bulletin.tsx", import.meta.url), "utf8");
  assert.match(component, /section.title === "예배 순서" \? <div className="web-bulletin-worship-links"/);
  assert.ok(component.indexOf('className="web-bulletin-quick-link web-bulletin-english-sermon"') > component.indexOf('className="web-bulletin-reader-nav"'));
  assert.match(component, /href="https:\/\/www.hjservice.org\/Auth\/Login.aspx" target="_blank" rel="noopener noreferrer"/);
});

test("next prayer is a separate worship footer, not a numbered item or staff member", () => {
  const component = readFileSync(new URL("../src/components/web-bulletin.tsx", import.meta.url), "utf8");
  assert.ok(component.indexOf('className="web-bulletin-next-prayer"') > component.indexOf('className="web-bulletin-footnote"'));
  assert.doesNotMatch(component, /row.title.trim\(\) === "기도" && nextPrayerPerson/);
  const next = { ...row("next", ""), title: "다음 주 기도", person: "김도현 형제" };
  const prayer = { ...row("prayer", ""), title: "기도", person: "이진혁 형제" };
  const leader = { ...row("leader", ""), title: "청년리더 · 순장", person: "임주환 형제\n안은지 자매" };
  const content = { time: "14:00", sections: [
    { title: "예배 순서", visible: true, rows: [prayer] },
    { title: "섬기는 사람들", visible: true, rows: [leader, next] },
  ] };
  assert.equal(bulletinNextPrayerPerson(content), "김도현 형제");
  assert.deepEqual(Array.from(bulletinReaderSections(content)[1].rows), [leader]);
  assert.equal(content.sections[1].rows.length, 2);
  content.sections[0].rows.push(next);
  assert.equal(bulletinReaderSections(content)[0].rows.length, 1);
  content.sections.forEach(section => { section.visible = false; });
  assert.equal(bulletinNextPrayerPerson(content), "");
});

test("bulletin time uses a readable worship label without changing stored time", () => {
  assert.equal(formatBulletinTime("14:00"), "오후 2시 예배");
  assert.equal(formatBulletinTime("14:00", "en"), "2 PM Worship");
  assert.equal(formatBulletinTime("00:00"), "오전 12시 예배");
  assert.equal(formatBulletinTime("12:30"), "오후 12시 30분 예배");
  assert.equal(formatBulletinTime("09:05", "en"), "9:05 AM Worship");
  assert.equal(formatBulletinTime("invalid"), "invalid");
});

test("calendar sync preserves explicit sheet dates and recurring days without guessing", () => {
  const source = [row("sheet-0-row-1", "12/6 (주일) 오후 4:20"), row("sheet-0-row-2", "12월 7일 - 12월 19일"), row("sheet-0-row-3", "매주 수요일 오후 8시"), row("sheet-0-row-4", "다음 주 예정"), row("sheet-0-row-5", "2026-12-13 모임")];
  const result = announcementCalendarRows(source);
  assert.deepEqual(Array.from(result, x => x.id), ["calendar-sheet-0-row-1", "calendar-sheet-0-row-2", "calendar-sheet-0-row-3", "calendar-sheet-0-row-5"]);
  assert.equal(result[1].body, source[1].body);
  assert.equal(source[0].id, "sheet-0-row-1");
  const manual = row("manual", "직접 입력");
  const merged = mergeAnnouncementCalendar([manual, row("calendar-sheet-0-row-9", "old")], result);
  assert.equal(merged[0], manual);
  assert.equal(merged.length, 5);
  assert.deepEqual(mergeAnnouncementCalendar(merged, result), merged);
  assert.deepEqual(Array.from(mergeAnnouncementCalendar(merged, [])), [manual]);
  assert.throws(() => mergeAnnouncementCalendar(Array.from({length:50}, (_, i) => row(`manual-${i}`, `일정 ${i}`)), result), /calendar-limit/);
});

test("English sermon retains full supplied text and permanent bulletin QR has no date", () => {
  const paragraphs = JSON.parse(readFileSync(new URL("../src/content/sermons/2026-12-06.en.json", import.meta.url), "utf8"));
  assert.equal(paragraphs[0], "The Light That Begins in Darkness");
  assert.equal(paragraphs.at(-1), "I bless you in the name of the Lord. Amen.");
  assert.ok(paragraphs.join(" ").split(/\s+/).length > 3300);
  const share = readFileSync(new URL("../src/components/prayer-share.tsx", import.meta.url), "utf8");
  assert.match(share, /new URL\("\/bulletin", origin\)/);
  assert.match(share, /description=\{t\("bulletinPermanentQr"\)\}/);
});
