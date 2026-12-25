import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const { validAnnouncementDate, announcementStatus, groupAnnouncements, mergeAnnouncementPriorities } = loadTsModule("../src/lib/bulletin-announcement-priority.ts");
const { validBulletinContent, emptyBulletinContent } = loadTsModule("../src/lib/bulletin-content.ts");
const row = (id, extra = {}) => ({ id, title: id, body: "Details", person: "", url: "", image: "", standing: false, ...extra });

test("announcement priorities are optional, validated, and require a real deadline", () => {
  const content = emptyBulletinContent();
  const item = row("notice"); content.sections[1].rows = [item];
  assert.equal(validBulletinContent(content), true);
  for (const priority of ["normal", "important"]) { item.announcementPriority = priority; assert.equal(validBulletinContent(content), true); }
  item.announcementPriority = "deadline";
  assert.equal(validBulletinContent(content), false);
  for (const invalid of ["2026-02-30", "2026-13-01", "invalid", null, 123]) { item.deadlineDate = invalid; assert.equal(validBulletinContent(content), false); }
  item.deadlineDate = "2026-12-06"; item.linkLabel = "신청하기";
  assert.equal(validBulletinContent(content), true);
  item.linkLabel = "x".repeat(81); assert.equal(validBulletinContent(content), false);
  item.linkLabel = ""; item.announcementPriority = "critical"; assert.equal(validBulletinContent(content), false);
  assert.equal(validAnnouncementDate("2028-02-29"), true);
  assert.equal(validAnnouncementDate("2027-02-29"), false);
});

test("reader promotes at most two, keeps stable order, and demotes expired deadlines", () => {
  const rows = [row("general"), row("important1", { announcementPriority: "important" }), row("expired", { announcementPriority: "deadline", deadlineDate: "2026-12-04" }), row("due", { announcementPriority: "deadline", deadlineDate: "2026-12-06" }), row("important2", { announcementPriority: "important" })];
  const original = JSON.stringify(rows);
  const grouped = groupAnnouncements(rows, "2026-12-06");
  assert.deepEqual(Array.from(grouped.featured, r => r.id), ["due", "important1"]);
  assert.deepEqual(Array.from(grouped.regular, r => r.id), ["important2", "general", "expired"]);
  assert.equal(JSON.stringify(rows), original);
  assert.equal(announcementStatus(rows[3], "2026-12-06"), "today");
  assert.equal(announcementStatus(rows[2], "2026-12-06"), "expired");
  assert.equal(announcementStatus(row("bad", { announcementPriority: "deadline", deadlineDate: "bad" }), "2026-12-06"), "normal");
  assert.equal(groupAnnouncements([], "2026-12-06").featured.length, 0);
});

test("sheet resync preserves editorial metadata across row moves and body changes, never by row number alone", () => {
  const existing = [row("sheet-0-row-3", { title: "수련회 신청", announcementPriority: "deadline", deadlineDate: "2026-12-13", linkLabel: "신청하기" }), row("sheet-0-row-4", { title: "기도회", announcementPriority: "important" })];
  const incoming = [row("sheet-0-row-3", { title: "새로운 광고" }), row("sheet-0-row-9", { title: " 수련회   신청 ", body: "Updated sheet details", url: "https://example.com/apply" })];
  const snapshot = JSON.stringify([existing, incoming]);
  const merged = mergeAnnouncementPriorities(existing, incoming);
  assert.equal(merged[0].announcementPriority, undefined);
  assert.equal(merged[1].announcementPriority, "deadline");
  assert.equal(merged[1].deadlineDate, "2026-12-13");
  assert.equal(merged[1].linkLabel, "신청하기");
  assert.equal(merged[1].body, "Updated sheet details");
  assert.equal(merged[1].url, "https://example.com/apply");
  assert.equal(JSON.stringify([existing, incoming]), snapshot);
});

test("duplicate titles only inherit uniquely matching content and links", () => {
  const existing = [row("a", { title: "모임", body: "A", announcementPriority: "important" }), row("b", { title: "모임", body: "B" })];
  assert.equal(mergeAnnouncementPriorities(existing, [row("new", { title: "모임", body: "A" })])[0].announcementPriority, "important");
  assert.equal(mergeAnnouncementPriorities(existing, [row("new", { title: "모임", body: "C" })])[0].announcementPriority, undefined);
  const duplicates = [row("new1", { title: "모임", body: "A" }), row("new2", { title: "모임", body: "A" })];
  assert.equal(mergeAnnouncementPriorities(existing, duplicates).every(r => r.announcementPriority === undefined), true);
});

test("editor uses priority-preserving sync and rendering keeps links safe", () => {
  const editor = readFileSync(new URL("../src/components/web-bulletin-editor.tsx", import.meta.url), "utf8");
  const reader = readFileSync(new URL("../src/components/bulletin-announcements.tsx", import.meta.url), "utf8");
  assert.match(editor, /draft=\{\{ rows: section.rows, dates: content.sections\[3\].rows \}\}/);
  const review = readFileSync(new URL("../src/lib/bulletin-sync-review.ts", import.meta.url), "utf8");
  assert.match(review, /mergeAnnouncement\(before, row\)/);
  assert.match(editor, /bulletinDeadlineRequired/);
  assert.match(reader, /safeBulletinUrl\(row.url\)/);
  assert.match(reader, /rel="noopener noreferrer"/);
  assert.doesNotMatch(reader, /dangerouslySetInnerHTML/);
});
