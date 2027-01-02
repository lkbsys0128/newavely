import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";
import { readFileSync } from "node:fs";
const { bulletinCalendarKeyboardDate, bulletinEventDates, bulletinCalendarRows, calendarDays, calendarMonth, pacificCalendarToday } = loadTsModule("../src/lib/bulletin-calendar.ts");
const row = (body, id = "manual") => ({ id, title: "모임", body, url: "", image: "", person: "", standing: false });
const dates = text => Array.from(bulletinEventDates(row(text), "2026-12-06", "2026-12-01"));
const { mergeAnnouncementCalendar } = loadTsModule("../src/lib/bulletin-announcements.ts");

test("calendar event markers use an accent bar distinct from seasonal snow", () => {
  const css = readFileSync(new URL("../src/components/bulletin-calendar.module.css", import.meta.url), "utf8");
  const marker = css.match(/\.marker i\s*\{([^}]+)\}/)?.[1] ?? "";
  assert.match(marker, /width:\s*14px/);
  assert.match(marker, /height:\s*4px/);
  assert.match(marker, /background:\s*var\(--accent\)/);
  assert.match(marker, /flex:\s*0 0 14px/);
  assert.doesNotMatch(marker, /currentColor|50%/);
  const component = readFileSync(new URL("../src/components/bulletin-calendar.tsx", import.meta.url), "utf8");
  assert.match(component, /styles\.marker\} aria-hidden="true"/);
  assert.match(component, /bulletinCalendarEvents.*\$\{count\}/);
});

test("calendar removes link-only duplicates and keeps current announcement links", () => {
  const announcements = [
    { ...row("12월 13일 2부 예배", "announcement-1"), title: "수료식", url: "https://example.com/form" },
    { ...row("교육: 12월 13일\n세례식: 12월 27일", "announcement-2"), title: "세례식", url: "https://example.com/baptism" },
  ];
  const manual = announcements.map((item, index) => ({ ...item, id: `manual-${index}`, url: "https://example.com/old" }));
  manual[0].body = " 12월 13일  2부 예배\n";
  const content = { sections: [
    { title: "광고", visible: true, rows: announcements },
    { title: "캘린더", visible: true, rows: manual },
  ] };
  const before = JSON.stringify(content);
  const result = Array.from(bulletinCalendarRows(content, "2026-12-06"));
  assert.deepEqual(result, announcements);
  assert.equal(result.filter(item => bulletinEventDates(item, "2026-12-06", "2026-12-01").includes("2026-12-13")).length, 2);
  assert.equal(result.filter(item => bulletinEventDates(item, "2026-12-06", "2026-12-01").includes("2026-12-27")).length, 1);
  assert.equal(JSON.stringify(content), before);
});

test("calendar keeps same-title events with different times, dates or people", () => {
  const items = [row("12월 13일 오후 2시", "one"), row("12월 13일 오후 4시", "two"), row("12월 20일 오후 2시", "three"), { ...row("12월 13일 오후 2시", "four"), person: "다른 담당자" }];
  const content = { sections: [{ title: "캘린더", visible: true, rows: items }] };
  assert.equal(bulletinCalendarRows(content, "2026-12-06").length, 4);
});

test("a repeated date in a range does not add an unknown-time copy to the published day", () => {
  const notice = { ...row("12월 7일~12월 19일 새벽 5:00, 12/18 특송", "sheet-0-row-11"), title: "연말 특별 새벽 기도" };
  const event = (id, time, changes = {}) => ({ ...notice, id,
    schedule: { sourceId: notice.id, date: "2026-12-18", time, allDay: false, ...changes } });
  const timed = event("generated-sheet-0-row-11-10", "05:00");
  const unknown = event("generated-sheet-0-row-11-12", "");
  const calendar = rows => Array.from(bulletinCalendarRows({ sections: [
    { title: "광고", visible: true, rows: [notice] },
    { title: "캘린더", visible: true, rows },
  ] }, "2026-12-06"));
  assert.deepEqual(calendar([timed, unknown]), [timed]);
  assert.deepEqual(calendar([unknown, timed]), [timed]);
  const distinct = [timed, event("late", "07:00"), event("other-day", "", { date: "2026-12-19" }),
    event("all-day", "", { allDay: true }), { ...unknown, id: "other-person", person: "담당자" }];
  assert.deepEqual(calendar([unknown, ...distinct]), distinct);
  for (const sourceId of ["", "other-notice"]) {
    const separate = event("separate", "", { sourceId });
    assert.deepEqual(calendar([timed, separate]), [timed, separate]);
  }
});

test("calendar sync removes stale link duplicates, remains idempotent and preserves unrelated manual events", () => {
  const imported = { ...row("12월 13일", "calendar-sheet-0-row-4"), url: "https://example.com/new" };
  const manual = row("12월 20일", "manual-other");
  const existing = [{ ...imported, id: "legacy-manual", url: "https://example.com/old" }, manual];
  const before = JSON.stringify(existing);
  const merged = Array.from(mergeAnnouncementCalendar(existing, [imported, { ...imported, id: "calendar-sheet-0-row-9" }]));
  assert.deepEqual(merged, [manual, imported]);
  assert.deepEqual(Array.from(mergeAnnouncementCalendar(merged, [imported])), merged);
  assert.equal(JSON.stringify(existing), before);
});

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
  const result = Array.from(bulletinCalendarRows(content, "2026-12-06"));
  assert.equal(result.length, 2);
  assert.equal(result[0].body, "12월 13일");
  assert.equal(result[1].id, "manual");
  content.sections[1].visible = false;
  assert.equal(bulletinCalendarRows(content, "2026-12-06").length, 0);
  content.sections[1].visible = true;
  content.sections[0].visible = false;
  assert.deepEqual(Array.from(bulletinCalendarRows(content, "2026-12-06")).map(item => item.id), ["manual"]);
});

test("December announcement fixture maps dinner, baptism and retreat dates", () => {
  const rows = JSON.parse(readFileSync(new URL("../src/app/design-preview/december-announcements.json", import.meta.url), "utf8"));
  assert.deepEqual(dates(rows.find(item => item.title === "새가족 만찬").body), ["2026-12-06"]);
  assert.deepEqual(dates(rows.find(item => item.title === "성탄절 세례식").body), ["2026-12-13", "2026-12-27"]);
  const dawnDates = dates(rows.find(item => item.title === "연말 특별 새벽기도").body);
  assert.equal(dawnDates.length, 12);
  assert.ok(!dawnDates.includes("2026-12-13"));
});


test("public bulletin calendar keyboard navigation crosses month and year boundaries in UTC", () => {
  assert.equal(bulletinCalendarKeyboardDate("2026-12-31", "ArrowRight"), "2027-01-01");
  assert.equal(bulletinCalendarKeyboardDate("2027-01-01", "ArrowLeft"), "2026-12-31");
  assert.equal(bulletinCalendarKeyboardDate("2028-03-01", "ArrowUp"), "2028-02-23");
  assert.equal(bulletinCalendarKeyboardDate("2028-02-28", "ArrowRight"), "2028-02-29");
  assert.equal(bulletinCalendarKeyboardDate("2027-01-01", "ArrowDown"), "2027-01-08");
  assert.equal(bulletinCalendarKeyboardDate("2027-01-01", "Home"), "2026-12-27");
  assert.equal(bulletinCalendarKeyboardDate("2027-01-01", "End"), "2027-01-02");
  assert.equal(bulletinCalendarKeyboardDate("2027-01-01", "Tab"), null);
  assert.equal(bulletinCalendarKeyboardDate("2027-01-01", "Enter"), null);
  assert.equal(bulletinCalendarKeyboardDate("invalid", "ArrowLeft"), null);
});
