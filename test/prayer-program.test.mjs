import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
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
