import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";
import { readFileSync } from "node:fs";
const { bulletinEventDates, bulletinCalendarRows, calendarDays, calendarMonth, pacificCalendarToday } = loadTsModule("../src/lib/bulletin-calendar.ts");
const row = (body, id = "manual") => ({ id, title: "모임", body, url: "", image: "", person: "", standing: false });
const dates = text => Array.from(bulletinEventDates(row(text), "2026-12-06", "2026-12-01"));

test("bulletin calendar parses event dates, ranges and year boundaries without eligibility dates", () => {
  assert.deepEqual(dates("12월 6일 오후 4시\n대상: 2026년 1월 1일 이후 등록"), ["2026-12-06"]);
  assert.deepEqual(dates("12월 7–9일"), ["2026-12-07", "2026-12-08", "2026-12-09"]);
  assert.deepEqual(dates("12/7 - 12/9"), ["2026-12-07", "2026-12-08", "2026-12-09"]);
  assert.deepEqual(dates("2026-12-13\n2026.12.27"), ["2026-12-13", "2026-12-27"]);
  assert.deepEqual(dates("12월 31일~1월 2일"), ["2026-12-31", "2027-01-01", "2027-01-02"]);
  assert.deepEqual(dates("1월 3일"), ["2027-01-03"]);
  assert.deepEqual(dates("2월 30일\n12월 32일\n다음 주 모임"), []);
  assert.deepEqual(dates("12월 13일, 12월 13일"), ["2026-12-13"]);
});

test("weekly dates and leap-year calendar use stable UTC cells and Pacific today", () => {
  assert.deepEqual(dates("매주 수요일 오후 8시"), ["2026-12-02", "2026-12-09", "2026-12-16", "2026-12-23", "2026-12-30"]);
  assert.equal(calendarDays("2028-02-01").length, 42);
  assert.ok(calendarDays("2028-02-01").includes("2028-02-29"));
  assert.equal(calendarMonth("2026-12-06", 1), "2027-01-01");
  assert.equal(pacificCalendarToday(new Date("2026-12-06T02:00:00Z")), "2026-12-05");
});

test("calendar follows current published announcements, retains manual entries and respects hidden sections", () => {
  const announcement = row("12월 13일", "sheet-0-row-1");
  const manual = row("날짜 미정");
  const content = { time: "14:00", sections: [
    { title: "광고", visible: true, rows: [announcement, row("12월 생일 축하", "birthday")] },
    { title: "캘린더", visible: true, rows: [{ ...announcement, id: "calendar-sheet-0-row-1", body: "12월 6일" }, manual] },
  ] };
  const result = Array.from(bulletinCalendarRows(content));
  assert.equal(result.length, 2);
  assert.equal(result[0].body, "12월 13일");
  assert.equal(result[1].id, "manual");
  content.sections[1].visible = false;
  assert.equal(bulletinCalendarRows(content).length, 0);
  content.sections[1].visible = true;
  content.sections[0].visible = false;
  assert.deepEqual(Array.from(bulletinCalendarRows(content)).map(item => item.id), ["manual"]);
});

test("December announcement fixture maps dinner, baptism and retreat dates", () => {
  const rows = JSON.parse(readFileSync(new URL("../src/app/design-preview/december-announcements.json", import.meta.url), "utf8"));
  assert.deepEqual(dates(rows.find(item => item.title === "새가족 만찬").body), ["2026-12-06"]);
  assert.deepEqual(dates(rows.find(item => item.title === "성탄절 세례식").body), ["2026-12-13", "2026-12-27"]);
  const dawnDates = dates(rows.find(item => item.title === "연말 특별 새벽기도").body);
  assert.equal(dawnDates.length, 12);
  assert.ok(!dawnDates.includes("2026-12-13"));
});
