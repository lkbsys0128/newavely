import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const { translatedText, translatedBulletinRow, validBulletinEnglish } = loadTsModule("../src/lib/bulletin-translation.ts");
const { emptyBulletinContent, validBulletinContent, bulletinNextPrayerPerson } = loadTsModule("../src/lib/bulletin-content.ts");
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
  source.reflectionNotes[0].note = "변경";
  assert.equal(translatedBulletinRow(source, "en").reflectionNotes.length, 0);
  assert.equal(translatedBulletinRow(source, "ko").reflectionNotes[0].note, "변경");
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
  assert.match(document, /className="web-bulletin-language"><LanguageToggle \/>/);
  assert.match(document, /className="web-bulletin-title-top"><p>\{t\("bulletinCommunity"\)\}<\/p><div className="web-bulletin-language">/);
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
