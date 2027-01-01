import assert from "node:assert/strict";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";
const { identifySermonPdfs, parseSermonPdf, pdfDate, discussionRows, mergeDiscussion, normalizePassage } = loadTsModule("../src/lib/sermon-pdf.ts");
const { validBulletinContent, emptyBulletinContent, newBulletinRow } = loadTsModule("../src/lib/bulletin-content.ts");
const { reflectionParts, reflectionParagraphs } = loadTsModule("../src/lib/bulletin-reflection.ts");
const { parseBulletinGeneration } = loadTsModule("../src/lib/bulletin-generation.ts");

const guide = [
  "주일 제목 (마태복음 2:1~12)", "도입: 새해를 맞는 마음",
  "1. 믿음은 ‘작은 순종’에서 시작됩니다. 해설에 ‘별도 표현’이 있습니다.",
  "2. 사랑은 ‘함께 걷는 것’입니다. 둘째 해설입니다.",
  "나눔 질문", "1. 언제였나요?", "2. 무엇을 할까요?",
].join("\n");

test("sermon and guide resolve the same scripture, without confusing the filenames for worship assignments", () => {
  const manuscript = parseSermonPdf("제목: 주일 제목\n본문: 마 2:1~12\n설교 본문", "manuscript");
  const notes = parseSermonPdf(guide, "group");
  assert.equal(notes.passage, "마태복음 2:1–12");
  assert.equal(manuscript.bibleUrl, notes.bibleUrl);
  assert.match(notes.bibleUrl, /VL=40&CN=2&/);
  assert.equal(normalizePassage("마 29:1"), undefined);
  assert.equal(normalizePassage("마 2:12-1"), undefined);
  assert.equal(pdfDate("12_27_2026 notes.pdf"), "2026-12-27");
  assert.equal(pdfDate("2026년 12월 27일 설교.pdf".normalize("NFD")), "2026-12-27");
  assert.equal(pdfDate("notes.pdf"), "");
  assert(!("manuscript" in notes));
  assert(!("discussion" in manuscript));
});
test("only heading quotes become blanks and exactly one explanation matches each paragraph", () => {
  const data = parseSermonPdf(guide, "group").discussion;
  assert.equal(data.introduction, "새해를 맞는 마음");
  assert.equal(data.applications, "1. 언제였나요?\n\n2. 무엇을 할까요?");
  assert.equal(data.reflections[1].answer, "함께 걷는 것");
  const row = discussionRows(data)[1];
  const paragraphs = reflectionParagraphs(row.body);
  assert.equal(paragraphs.length, 2);
  paragraphs.forEach((text, i) => {
    assert.equal(row.reflectionNotes[i].text, text);
    assert.equal(reflectionParts(text).filter(x => x.answer).length, 1);
  });
  assert.equal(row.reflectionNotes[0].note, "해설에 ‘별도 표현’이 있습니다.");
});
test("two PDFs are sorted by content in either order and ambiguous selections are rejected", () => {
  const manuscript = { filename: "2027년 1월 3일 원고.pdf", text: "제목: 주일 제목\n본문: 마 2:1–12\n말씀" };
  const group = { filename: "01_03_2027 자료 (1).pdf", text: guide.replace("나눔 질문", " 적용 질문 ").normalize("NFD") };
  for (const files of [[manuscript, group], [group, manuscript]]) {
    const sorted = identifySermonPdfs(...files);
    assert.equal(sorted.manuscript, manuscript);
    assert.equal(sorted.group, group);
    assert.equal(pdfDate(sorted.manuscript.filename), "2027-01-03");
    assert.equal(pdfDate(sorted.group.filename), "2027-01-03");
  }
  assert.equal(identifySermonPdfs(group, group), undefined);
  assert.equal(identifySermonPdfs(manuscript, manuscript), undefined);
});
test("each statement may have a blank or be complete, independent of quotes in notes", () => {
  const mixed = guide.replace("‘작은 순종’", "작은 순종");
  const { reflections } = parseSermonPdf(mixed, "group").discussion;
  assert.equal(reflections[0].answer, "");
  assert.equal(reflections[0].note, "해설에 ‘별도 표현’이 있습니다.");
  assert.equal(reflections[1].answer, "함께 걷는 것");
});
test("ambiguous, partial and misclassified inputs fail before changing the editor", () => {
  for (const broken of ["", guide.replace("2. 사랑", "3. 사랑"), guide.replace("순종’", "순종"), guide.replace("‘작은 순종’", "‘’"), guide.replace("사랑은", "‘사랑’은"), guide.replace("둘째 해설입니다.", ""), "a".repeat(60001)]) {
    assert.throws(() => parseSermonPdf(broken, "group"));
  }
  assert.throws(() => parseSermonPdf(guide, "manuscript"));
});
test("a reflection-only patch preserves IDs, attachments, order, English sermon and surrounding manual fields", () => {
  const content = emptyBulletinContent();
  content.englishSermon = { title: "Translation", text: "Existing English" };
  const prev = { ...newBulletinRow("묵상하기"), body: "Manual", url: "https://example.org" };
  const rows = [newBulletinRow("도입"), newBulletinRow("별도 순서"), prev, newBulletinRow("적용하기")];
  content.sections[2].rows = rows;
  const candidate = discussionRows(parseSermonPdf(guide, "group").discussion)[1];
  const updated = mergeDiscussion(rows, [candidate]);
  assert.equal(prev.body, "Manual");
  assert.equal(updated[2].id, prev.id); assert.equal(updated[2].url, prev.url);
  for (const i of [0, 1, 3]) assert.equal(updated[i], rows[i]);
  content.sections[2].rows = updated;
  assert.equal(validBulletinContent(content), true);
  assert.equal(content.englishSermon.text, "Existing English");
  assert.throws(() => mergeDiscussion([...rows, newBulletinRow("묵상 하기")], [candidate]));
  const pair = { ko: "순종", en: "obedience" };
  const bilingual = parseBulletinGeneration("sharing", { introduction: pair, points: [
    { number: 1, before: "Faith begins with", answer: "small acts of obedience", after: ".", note: pair },
    { number: 2, before: "Love means", answer: "walking together", after: ".", note: pair },
  ], applications: "When? What will you do?", warnings: [] }, [], parseSermonPdf(guide, "group").discussion);
  const translated = mergeDiscussion(updated, [bilingual.rows[1]]);
  assert.equal(translated[2].en.reflectionNotes.value.map(item => item.text).join("\n\n"), translated[2].en.body.value);
  assert.equal(translated[2].en.reflectionNotes.source, JSON.stringify(translated[2].reflectionNotes));
  assert.equal(translated[0], rows[0]);
});
