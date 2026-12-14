import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("prayer reader uses the bulletin's document header and compact numbered rows", () => {
  const source = read("../src/components/prayer-program.tsx");
  assert.match(source, /web-bulletin-title/);
  assert.match(source, /web-bulletin-row-heading/);
  assert.match(source, /web-bulletin-sequence/);
  assert.match(source, /<ol className="prayer-worship-list"/);
  assert.match(source, /\{entry.title\}/);
  assert.match(source, /\{entry.detail\}/);
  assert.match(source, /<PrayerEntryLinks entry=\{entry\}/);
  assert.doesNotMatch(source, /dangerouslySetInnerHTML|prayer-order-heading/);
  const page = read("../src/components/prayer-meeting-page.tsx");
  assert.match(page, /<PageView view="prayer-program">[\s\S]*meeting \? <PrayerProgram meeting=\{meeting\}/);
  assert.match(page, /canEdit && !editing/);
  assert.match(page, /savePrayerMeeting/);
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
  assert.equal($(".prayer-leader").text(), "김 - 예시");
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
