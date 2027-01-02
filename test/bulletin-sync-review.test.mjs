import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";

const { reviewAnnouncements, applyAnnouncementChanges, syncTranslation, editAnnouncementLink, resetCopiedSheetLinks } = loadTsModule("../src/lib/bulletin-sync-review.ts");
const { announcementCalendarRows, parseAnnouncementCells, allAnnouncementRows } = loadTsModule("../src/lib/bulletin-announcements.ts");
const notice = (n, title, body = "") => ({ id: "sheet-0-row-" + n, title, body, person: "", url: "", image: "", standing: false });
const event = (row, time) => ({
  ...row, id: "generated-" + row.id + "-0",
  schedule: { sourceId: row.id, date: "2026-12-13", time, allDay: false },
});

test("sync removes a linked empty-time copy only when the change is accepted", () => {
  const item = notice(11, "새벽기도", "12월 13일 새벽 5시");
  const draft = { rows: [item], dates: [event(item, "05:00"), { ...event(item, ""), id: "duplicate" }] };
  const { changes } = reviewAnnouncements(draft, draft);
  assert.equal(changes.length, 1);
  assert.equal(changes[0].nextDates.length, 1);
  assert.equal(applyAnnouncementChanges(draft, []).dates.length, 2);
  const updated = applyAnnouncementChanges(draft, changes);
  assert.equal(updated.dates[0].schedule.time, "05:00");
  assert.equal(reviewAnnouncements(updated, draft).changes.length, 0);
});

test("checking one update leaves skipped, missing and manual notices and dates intact", () => {
  const first = { ...notice(1, "수련회", "기존"), image: "https://example.org/photo.jpg", person: "담당자",
    linkLabel: "신청", announcementPriority: "deadline", deadlineDate: "2026-12-15" };
  const second = notice(2, "식사", "1시");
  const manual = { ...notice(3, "수기"), id: "manual" };
  const draft = { rows: [first, second, manual], dates: [event(first, "10:00"), event(second, "13:00"), manual] };
  const incoming = { rows: [notice(1, "식사", "2시"), notice(2, "수련회", "변경")], dates: [] };
  incoming.dates.push(event(incoming.rows[1], "11:00"));
  const original = JSON.stringify([draft, incoming]);
  const { changes, kept } = reviewAnnouncements(draft, incoming);
  assert.equal(changes.length, 2);
  assert.equal(kept[0], manual);
  assert.equal(JSON.stringify(applyAnnouncementChanges(draft, [])), JSON.stringify(draft));
  const result = applyAnnouncementChanges(draft, [changes[1]]);
  assert.deepEqual({ ...result.rows[0] }, { ...first, body: "변경" });
  assert.equal(result.rows[1], second);
  assert.equal(result.rows[2], manual);
  assert.ok(result.dates.includes(manual) && result.dates.includes(draft.dates[1]));
  assert.equal(new Set(result.dates.map(row => row.id)).size, 3);
  assert.equal(result.dates.find(row => row.schedule?.sourceId === first.id).schedule.time, "11:00");
  assert.equal(JSON.stringify([draft, incoming]), original);
  assert.equal(reviewAnnouncements(result, incoming).changes.length, 1);
});

test("a reused sheet position adds a separate notice and links its own dates on repeated sync", () => {
  const old = notice(3, "이전", "12/12");
  const fresh = notice(3, "새 항목", "12/13");
  const draft = { rows: [old], dates: announcementCalendarRows([old]) };
  const incoming = { rows: [fresh], dates: announcementCalendarRows([fresh]) };
  const review = reviewAnnouncements(draft, incoming);
  assert.equal(review.changes[0].before, undefined);
  const next = applyAnnouncementChanges(draft, review.changes);
  assert.notEqual(next.rows[1].id, old.id);
  assert.equal(next.dates[1].id, "calendar-" + next.rows[1].id);
  assert.equal(next.dates[0], draft.dates[0]);
  assert.equal(reviewAnnouncements(next, incoming).changes.length, 0);
});

test("only a unique duplicate matches and an unchanged sheet reorder makes no edits", () => {
  const draft = { rows: [notice(1, "모임", "A"), notice(2, "모임", "B")], dates: [] };
  const incoming = { rows: [notice(5, "모임", "B"), notice(6, "모임", "C")], dates: [] };
  const review = reviewAnnouncements(draft, incoming);
  assert.equal(review.unchanged[0], draft.rows[1]);
  assert.equal(review.changes[0].before, undefined);
  assert.equal(review.kept[0], draft.rows[0]);
  assert.equal(reviewAnnouncements(draft, { rows: [...draft.rows].reverse(), dates: [] }).changes.length, 0);
});

test("translation-only, link-only and event-only changes require review", () => {
  const row = notice(2, "기도회", "저녁");
  const en = { body: { source: row.body, value: "Evening" } };
  const draft = { rows: [{ ...row, en }], dates: [] };
  for (const incoming of [
    { rows: [{ ...row, en: { body: { source: row.body, value: "Tonight" } } }], dates: [] },
    { rows: [{ ...row, url: "https://example.org" }], dates: [] },
    { rows: [row], dates: [event(row, "20:00")] },
  ]) {
    const { changes } = reviewAnnouncements(draft, incoming);
    assert.equal(changes.length, 1);
    assert.equal(reviewAnnouncements(applyAnnouncementChanges(draft, changes, changes), incoming).changes.length, 0);
  }
  const { changes } = reviewAnnouncements(draft, { rows: [{ ...row, body: "아침" }], dates: [] });
  assert.equal(syncTranslation(changes[0].after, "body"), "");
  assert.equal(draft.rows[0].en.body.value, "Evening");
});

test("a hidden RSVP link is opt-in per notice on raw and summarized sync, even after reimport", () => {
  const cells = [["예배 시작광고"], ["제목", "세부 내용", "링크"], ["성탄 연합 예배", "12/20 본당", "RSVP"]]
    .map(row => row.map(text => ({ text, links: [] })));
  cells[2][2].links.push("https://example.org/newcomer-dinner");
  const [noticeRow] = allAnnouncementRows(parseAnnouncementCells(cells));
  const other = { ...notice(4, "수련회", "12/20"), url: "https://example.org/register" };
  const rows = [noticeRow, other];
  for (const dates of [announcementCalendarRows(rows), rows.map(row => event(row, "13:00"))]) {
    const draft = { rows: [], dates: [] };
    const incoming = { rows, dates };
    const { changes } = reviewAnnouncements(draft, incoming);
    const next = applyAnnouncementChanges(draft, changes, [changes[1]]);
    for (const list of [next.rows, next.dates]) {
      assert.equal(list[0].url, "");
      assert.equal(list[1].url, other.url);
    }
    const retry = reviewAnnouncements(next, incoming).changes;
    assert.equal(retry.length, 1);
    const reapplied = applyAnnouncementChanges(next, retry, changes);
    assert.equal(reapplied.rows[0].url, "");
    assert.equal(reapplied.dates.find(item => item.title === noticeRow.title).url, "");
    assert.equal(dates[0].url, "https://example.org/newcomer-dinner");
  }
});

test("a reused link after a text change is not retained in an otherwise unchanged calendar copy", () => {
  const old = { ...notice(7, "예배", "지난주"), url: "https://example.org/old" };
  const fresh = { ...old, body: "이번주" };
  const draft = { rows: [old], dates: [event(fresh, "12:00")] };
  const { changes } = reviewAnnouncements(draft, { rows: [fresh], dates: draft.dates });
  const next = applyAnnouncementChanges(draft, changes);
  assert.equal(next.rows[0].url, "");
  assert.equal(next.dates[0].url, "");
  assert.equal(draft.dates[0].url, old.url);
});

test("editing or copying a notice clears only its own inherited links", () => {
  const row = { ...notice(7, "예배", "12/20"), url: "https://example.org/form" };
  const manual = { ...row, id: "manual" };
  const custom = { ...event(row, "10:00"), url: "https://example.org/other" };
  const dates = [event(row, "09:00"), ...announcementCalendarRows([row]), custom, event(manual, "11:00")];
  const content = { sections: [{}, { rows: [row, manual] }, {}, { rows: dates }] };
  const copy = structuredClone(content);
  resetCopiedSheetLinks(copy);
  assert.deepEqual(copy.sections[3].rows.map(item => item.url), ["", "", custom.url, manual.url]);
  assert.equal(copy.sections[1].rows[0].url, "");
  assert.equal(copy.sections[1].rows[1].url, manual.url);
  assert.equal(row.url, manual.url);
  editAnnouncementLink(content, row, "");
  assert.deepEqual(dates.map(item => item.url), ["", "", custom.url, manual.url]);
});

test("either section exceeding its limit blocks the whole selection without truncation", () => {
  const full = Array.from({length: 50}, (_, i) => notice(i, "notice " + i));
  const add = notice(55, "extra");
  for (const draft of [{ rows: full, dates: [] }, { rows: [], dates: full }]) {
    const { changes } = reviewAnnouncements(draft, { rows: [add], dates: [event(add, "10:00")] });
    assert.equal(applyAnnouncementChanges(draft, changes), null);
    assert.equal(full.length, 50);
  }
});

test("copied Newavely announcements do not carry last Sunday's registration link", () => {
  const row = { ...notice(1, "신청"), id: "announcement-1", url: "https://example.org/rsvp" };
  const content = { sections: [{}, { rows: [row] }, {}, { rows: [event(row, "10:00")] }] };
  resetCopiedSheetLinks(content);
  assert.equal(row.url, "");
  assert.equal(content.sections[3].rows[0].url, "");
});
