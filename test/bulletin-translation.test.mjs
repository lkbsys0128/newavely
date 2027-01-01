import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const { translatedText, translatedBulletinRow, validBulletinEnglish, bulletinTitleSourceMatches } = loadTsModule("../src/lib/bulletin-translation.ts");
const { emptyBulletinContent, validBulletinContent, bulletinNextPrayerPerson, withWorshipLabels } = loadTsModule("../src/lib/bulletin-content.ts");
const row = () => ({ id: "one", title: "기도", person: "김도현 형제", body: "공동체", url: "https://example.com", image: "", standing: true,
  en: { title: { source: "기도", value: "Prayer" }, person: { source: "김도현 형제", value: "김도현 형제" }, body: { source: "공동체", value: "Community" } } });

test("English rendering preserves originals and non-text fields with field-level stale fallback", () => {
  const source = row(); const before = JSON.stringify(source);
  assert.equal(translatedBulletinRow(source, "ko"), source);
  const english = translatedBulletinRow(source, "en");
  assert.equal(english.title, "Prayer"); assert.equal(english.body, "Community");
  assert.equal(english.url, source.url); assert.equal(english.standing, true);
  assert.equal(JSON.stringify(source), before);
  source.body = "새 원문";
  assert.equal(translatedBulletinRow(source, "en").body, "새 원문");
  assert.equal(translatedBulletinRow(source, "en").title, "Prayer");
  assert.equal(translatedText("x", { source: "x", value: 7 }, "en"), "x");
  assert.equal(translatedText("x", { source: "x", value: " " }, "en"), "x");
});

test("English reflection explanations require the matching source notes snapshot", () => {
  const source = row(); source.reflectionNotes = [{ text: "공동체", note: "해설" }];
  source.en.reflectionNotes = { source: JSON.stringify(source.reflectionNotes), value: [{ text: "Community", note: "Explanation" }] };
  assert.equal(translatedBulletinRow(source, "en").reflectionNotes[0].note, "Explanation");
  source.reflectionNotes = [{ note: "해설", text: "공동체" }];
  assert.equal(translatedBulletinRow(source, "en").reflectionNotes[0].note, "Explanation");
  const saved = source.en.reflectionNotes.source;
  for (const malformed of ["not JSON", "null", "[]", "[{}]"]) {
    source.en.reflectionNotes.source = malformed;
    assert.equal(translatedBulletinRow(source, "en").reflectionNotes.length, 0);
  }
  source.en.reflectionNotes.source = saved;
  source.reflectionNotes[0].note = "변경";
  assert.equal(translatedBulletinRow(source, "en").reflectionNotes.length, 0);
  assert.equal(translatedBulletinRow(source, "ko").reflectionNotes[0].note, "변경");
});

test("reviewed worship title translations survive only approved spacing variants", () => {
  const pairs = [["경배와찬양", "경배와 찬양", "Praise & Worship"], ["성경봉독", "성경 봉독", "Scripture Reading"], ["결단찬양", "결단 찬양", "Song of Response"]];
  for (const [compact, spaced, english] of pairs) {
    for (const [previous, current] of [[compact, spaced], [spaced, compact]]) {
      const item = { ...row(), title: current, en: { title: { source: previous, value: english } } };
      const before = JSON.stringify(item);
      assert.equal(bulletinTitleSourceMatches(current, previous), true);
      assert.equal(translatedBulletinRow(item, "en").title, english);
      assert.equal(translatedBulletinRow(item, "ko").title, current);
      assert.equal(JSON.stringify(item), before);
      const defaults = withWorshipLabels({ ...row(), title: current, en: undefined });
      assert.equal(defaults.en.title.source, current);
      assert.equal(translatedBulletinRow(defaults, "en").title, defaults.en.title.value);
      assert.notEqual(defaults.en.title.value, current);
    }
  }
});

test("title spacing exceptions never acknowledge changed facts or other fields", () => {
  for (const [current, previous] of [["결단 찬양", "경배와찬양"], ["새 말씀 제목", "말씀 제목"], ["성경 봉독 누가복음", "성경봉독"], ["아버지 가방", "아버지가 방"], ["12/20 기도", "12/13 기도"]]) {
    assert.equal(bulletinTitleSourceMatches(current, previous), false);
    const item = { ...row(), title: current, en: { title: { source: previous, value: "Old translation" } } };
    assert.equal(translatedBulletinRow(item, "en").title, current);
  }
  const item = { ...row(), title: "성경 봉독", body: "성경 봉독", person: "성경 봉독", linkLabel: "성경 봉독", en: Object.fromEntries(["title", "body", "person", "linkLabel"].map(key => [key, { source: "성경봉독", value: "Scripture Reading" }])) };
  const english = translatedBulletinRow(item, "en");
  assert.equal(english.title, "Scripture Reading");
  for (const field of ["body", "person", "linkLabel"]) assert.equal(english[field], item[field]);
  item.en.title.value = " ";
  assert.equal(translatedBulletinRow(item, "en").title, item.title);
  delete item.en.title;
  assert.equal(translatedBulletinRow(item, "en").title, item.title);
});

test("English metadata validation rejects malformed, oversized and unsafe link data", () => {
  assert.equal(validBulletinEnglish({ body: { source: "x", value: "x".repeat(10001) } }), false);
  assert.equal(validBulletinEnglish({ title: null }), false);
  const value = emptyBulletinContent(); value.sections[0].rows = [row()];
  value.titleEn = { source: "주보", value: "Bulletin" };
  value.linksEn = [{ url: "https://example.com", title: { source: "링크", value: "Link" } }];
  assert.equal(validBulletinContent(value), true);
  value.linksEn[0].url = "javascript:alert(1)";
  assert.equal(validBulletinContent(value), false);
  value.linksEn = [{ url: "https://example.com" }, { url: "https://example.com" }];
  assert.equal(validBulletinContent(value), false);
});

test("next prayer semantic lookup remains Korean while its displayed text is localized", () => {
  const value = emptyBulletinContent(); const next = row(); next.title = "다음 주 기도";
  value.sections[4].rows.push(next);
  assert.equal(bulletinNextPrayerPerson(value, "en"), "김도현 형제");
  assert.equal(bulletinNextPrayerPerson(value), "김도현 형제");
});

test("public bulletin exposes the shared language selector without a menu or editor", () => {
  const component = readFileSync(new URL("../src/components/web-bulletin.tsx", import.meta.url), "utf8");
  const document = component.split("export function WebBulletinEditor")[0];
  assert.match(document, /className="reader-title-bar">\s*<Title><span lang=\{authoredLanguage\(displayTitle\)\}>\{displayTitle\}<\/span>\{mainTitle && <TitleHelp \/>\}<\/Title>\s*<div className="web-bulletin-tools"><LanguageToggle \/>\{shareAction\}/);
  assert.doesNotMatch(document, /t\("bulletinCommunity"\)/);
  const page = readFileSync(new URL("../src/components/bulletin-page.tsx", import.meta.url), "utf8");
  assert.match(page, /!webReader && share/);
  assert.match(page, /shareAction=\{webReader \? share : null\}/);
  assert.doesNotMatch(document, /<img src="\/newave-icon\.png"/);
  const toggle = readFileSync(new URL("../src/components/language-provider.tsx", import.meta.url), "utf8");
  assert.match(toggle, /aria-pressed=\{locale === value\}/);
  assert.match(toggle, /onClick=\{\(\) => setLocale\(value\)\}/);
});

test("sheet resync retains matching translations but stale bodies fall back, and calendar dates stay canonical", () => {
  const { mergeAnnouncementPriorities } = loadTsModule("../src/lib/bulletin-announcement-priority.ts");
  const { bulletinEventDates } = loadTsModule("../src/lib/bulletin-calendar.ts");
  const old = row(); old.body = "12월 13일"; old.en.body = { source: old.body, value: "December 13" };
  const incoming = { ...old, id: "moved", en: undefined };
  const merged = mergeAnnouncementPriorities([old], [incoming])[0];
  assert.equal(translatedBulletinRow(merged, "en").body, "December 13");
  assert.deepEqual(Array.from(bulletinEventDates(merged, "2026-12-06", "2026-12-01")), ["2026-12-13"]);
  incoming.body = "12월 20일";
  assert.equal(translatedBulletinRow(mergeAnnouncementPriorities([old], [incoming])[0], "en").body, "12월 20일");
});


test("Korean authored text is marked independently of the UI language", () => {
  const { authoredLanguage } = loadTsModule("../src/lib/content-language.ts");
  assert.equal(authoredLanguage("새 원문"), "ko");
  assert.equal(authoredLanguage("1. 회중 인사"), "ko");
  assert.equal(authoredLanguage("English title"), undefined);
  assert.equal(authoredLanguage(undefined), undefined);
  const component = readFileSync(new URL("../src/components/web-bulletin.tsx", import.meta.url), "utf8");
  assert.match(component, /lang=\{authoredLanguage\(row.body\)\}/);
});
