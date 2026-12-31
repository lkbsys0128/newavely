import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";

const { bulletinCard, bulletinPrint } = loadTsModule("../src/lib/bulletin-poster.ts");
const base = { id: "item", person: "", url: "", image: "", standing: false };

test("service poster uses the actual schedule and preserves both times and the complete text", () => {
  const row = { ...base, title: "연합예배", body: "2월 14일 소예배실에서 예배를 드립니다. 시간은 오전 9시와 11시입니다. 함께해 주세요." };
  const card = bulletinCard(row, "ko");
  assert.equal(card.art.body, "2월 14일\n오전 9시와 11시   ·   소예배실");
  assert.equal(card.row.body, row.body);
  const change = { ...row, body: row.body + " 일정 변경에 유의해 주세요." };
  assert.equal(bulletinCard(change, "ko").art.body, change.body.split(". ")[0] + ".");
});

test("trip poster keeps the RSVP, deadline and location without using stale translations", () => {
  const row = { ...base, title: "겨울 MT", body: "2월 6일 저녁 5시 반 빌딩3에서 만나요. 준비물을 챙겨 주세요.",
    url: "https://example.org/rsvp", linkLabel: "RSVP", announcementPriority: "deadline", deadlineDate: "2027-02-01",
    en: { body: { source: "옛 안내", value: "May 1–2" } } };
  const card = bulletinCard(row, "en");
  assert.equal(card.art.body, "2월 6일 저녁 5시 30분\n빌딩 3\nRSVP");
  assert.equal(card.row.url, row.url);
  assert.equal(card.row.deadlineDate, row.deadlineDate);
  assert.equal(card.row.body, row.body);
});

test("current English copy supplies the poster and the reader", () => {
  const title = "연합예배", body = "주일 안내";
  const value = "A Worship Service will be held in the main sanctuary on March 5 at 9:00 AM and 11:00 AM. Join us.";
  const card = bulletinCard({ ...base, title, body, en: { title: { source: title, value: "Worship Service" }, body: { source: body, value } } }, "en");
  assert.equal(card.art.body, "March 5\n9:00 AM and 11:00 AM · main sanctuary");
  assert.equal(card.row.body, value);
});

test("personal greeting copy stays out of the rendered reader, art and share fields", () => {
  for (const title of ["테스트 팀장님 인사", "새가족 소개"]) {
    const row = { ...base, title, person: "테스트", body: "테스트 개인 사유", image: "https://example.org/portrait.jpg",
      en: { body: { source: "테스트 개인 사유", value: "personal details" } } };
    for (const lang of ["ko","en"]) {
      assert.doesNotMatch(JSON.stringify(bulletinCard(row, lang)), /테스트|portrait|personal details/);
    }
    assert.equal(row.person, "테스트");
  }
});

test("ordinary events keep the original message, image and registration link", () => {
  for (const title of ["새가족 환영 만찬", "송별 모임 신청", "기도회"]) {
    const row = { ...base, title, body: "일정 변경 안내.\n다음 주에 만나요.", image: "https://example.org/event.jpg", url: "https://example.org/register" };
    const card = bulletinCard(row, "ko");
    assert.equal(card.row, row);
    assert.equal(card.caption, "일정 변경 안내.");
  }
});

test("ticket and group poster details are shown only when the bulletin supplies them", () => {
  const title = "새가족 등록";
  const body = "처음 오셨거나 등록하신 새가족분들은 예배 후 로비 웰컴팀으로 와 주세요.";
  const visit = bulletinCard({ ...base, title, body }, "ko");
  assert.equal(visit.art.body, "예배 후 로비 웰컴팀으로 와 주세요.");
  const meeting = bulletinCard({ ...base, title, body: body + " 처음 오신 분들은 목사님과 새가족 만남을 가져 주시기 바랍니다." }, "ko");
  assert.equal(meeting.art.body.split("\n").length, 3);
  assert.match(meeting.art.body, /목사님/);
  const group = { ...base, title: "순배정", body: "다음 주일에 새로운 순배정이 발표될 예정입니다." };
  assert.doesNotMatch(bulletinCard(group, "ko").art.body, /마지막/);
  const closing = { ...group, body: group.body + " 오늘은 마지막 순원들과 함께 즐거운 순모임 되시기 바랍니다." };
  assert.match(bulletinCard(closing, "ko").art.body, /마지막/);
  assert.equal(bulletinCard(closing, "ko").row.body, closing.body);
});

test("the bulletin alternates unequal print pairs and a single remaining print always spans the page", () => {
  const sequence = ["wide", "snapshot", "portrait", "wide", "portrait", "snapshot"];
  for (let count = 1; count <= 14; count++) {
    const layouts = Array.from({ length: count }, (_, i) => bulletinPrint(i, count, "공지").layout);
    const expected = Array.from({ length: count }, (_, i) => sequence[i % sequence.length]);
    if (count % 3 === 2) expected[count - 1] = "wide";
    assert.deepEqual(layouts, expected);
  }
});

test("poster art follows the announcement studio theme, without using titles as file paths", () => {
  for (const [subject, asset] of [["겨울 수련회", "print/trip"], ["수요 기도회", "print/dawn"], ["../untrusted", "sky"]]) {
    assert.equal(bulletinPrint(0, 3, subject).asset, asset);
  }
});
