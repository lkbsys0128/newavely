import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";

const { applyPrayerRoster, parsePrayerNames, prayerDefaults, prayerName, setPrayerName, validPrayerRoster } = loadTsModule("../src/lib/bulletin-prayer-roster.ts");
const { emptyBulletinContent, newBulletinRow, bulletinNextPrayerPerson, validBulletinContent, bulletinReaderSections } = loadTsModule("../src/lib/bulletin-content.ts");
const { applySermon, emptySermon } = loadTsModule("../src/lib/sermons.ts");

test("next prayer translates explicit titles and drops outdated titles after rotation", () => {
  const content = emptyBulletinContent();
  for (const [name, expected] of [["김하늘 장로", "Elder 김하늘"], ["이예림 목사", "Pastor 이예림"], ["김하늘 집사", "Deacon 김하늘"], ["이예림 자매", "이예림 자매"], ["김하늘 형제", "김하늘 형제"]]) {
    setPrayerName(content, "next", name);
    assert.equal(bulletinNextPrayerPerson(content, "ko"), name);
    assert.equal(bulletinNextPrayerPerson(content, "en"), expected);
  }
});
const roster = { start: "2027-01-03", names: ["첫째", "둘째", "셋째"], version: 0 };

test("Sunday schedule is independent of creation order, DST, and year", () => {
  assert.equal(prayerDefaults("2026-12-20", roster).next, undefined);
  assert.equal(prayerDefaults("2026-12-27", roster).current, undefined);
  assert.equal(prayerDefaults("2026-12-27", roster).next, "첫째");
  assert.equal(prayerDefaults("2027-01-17", roster).next, "첫째");
  assert.equal(prayerDefaults("2027-01-18", roster).current, undefined);
  assert.equal(prayerDefaults("2027-03-21", { ...roster, start: "2027-03-14" }).current, "둘째");
  assert.equal(prayerDefaults("2027-01-10", { ...roster, names: [] }).next, undefined);
  assert.deepEqual(Array.from(parsePrayerNames(" 첫째 , 둘째\r\n\n첫째 ")), ["첫째", "둘째", "첫째"]);
  assert.ok(validPrayerRoster(roster));
  for (const names of [[null], [" "], ["A,B"], ["A\nB"], ["A".repeat(121)], Array(101).fill("A")]) {
    assert.ok(!validPrayerRoster({ ...roster, names }));
  }
  assert.ok(!validPrayerRoster({ ...roster, start: "2027-01-04" }));
});

test("only the two assignments reach a copy, with manual overrides preserved on sermon import", () => {
  const old = emptyBulletinContent();
  setPrayerName(old, "current", "기존");
  const interim = applyPrayerRoster(old, "2026-12-27", roster);
  assert.equal(prayerName(interim, "current"), "기존");
  assert.equal(bulletinNextPrayerPerson(interim), "첫째");
  const copy = applyPrayerRoster(interim, "2027-01-03", roster);
  assert.equal(prayerName(copy, "current"), "첫째");
  assert.equal(bulletinNextPrayerPerson(copy), "둘째");
  assert.ok(!JSON.stringify(copy).includes("셋째"));
  assert.equal(bulletinReaderSections(copy)[0].rows.length, 9);
  assert.ok(validBulletinContent(copy));
  const special = applyPrayerRoster(copy, "2027-01-04", roster, "2027-01-03");
  assert.equal(prayerName(special, "current"), "");
  assert.equal(bulletinNextPrayerPerson(special), "");
  copy.sections[0].rows[2].title = "대표 기도";
  setPrayerName(copy, "current", "대체");
  const imported = applySermon(copy, { id: "sermon", version: 1, data: emptySermon("2027-01-03") });
  assert.equal(prayerName(imported, "current"), "대체");
  assert.equal(bulletinNextPrayerPerson(imported), "둘째");
  assert.equal(prayerName(old, "current"), "기존");
  assert.equal(bulletinNextPrayerPerson(old), "");
});

test("legacy staff/body assignment updates once, clears stale translations and can be removed", () => {
  const old = emptyBulletinContent();
  old.sections[4].rows.push({ ...newBulletinRow("다음주 기도"), body: "old", en: { body: { source: "old", value: "Old" } } });
  assert.equal(prayerName(old, "next"), "old");
  const next = applyPrayerRoster(old, "2027-01-10", roster);
  assert.equal(bulletinNextPrayerPerson(next, "en"), "셋째");
  assert.ok(!JSON.stringify(next).includes("old"));
  assert.equal(next.sections[0].rows.length, 9);
  setPrayerName(next, "next", "");
  assert.equal(bulletinNextPrayerPerson(next), "");
  assert.ok(validBulletinContent(next));
});
