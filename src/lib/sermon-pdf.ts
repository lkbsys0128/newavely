import { bibleBooks, buildBibleLink } from "./bible-links";
import { newBulletinRow, type BulletinRow } from "./bulletin-content";
import { reflectionParts } from "./bulletin-reflection";
import type { SermonInput } from "./sermons";

export type PdfMode = "manuscript" | "group";
export type DiscussionPart = "introduction" | "reflections" | "applications";
export type Discussion = Pick<SermonInput, DiscussionPart>;
export const discussionTitles = { introduction: "도입", reflections: "묵상하기", applications: "적용하기" };
export const parts: DiscussionPart[] = ["introduction", "reflections", "applications"];
const bookAbbreviations = "창 출 레 민 신 수 삿 룻 삼상 삼하 왕상 왕하 대상 대하 스 느 에 욥 시 잠 전 아 사 렘 애 겔 단 호 욜 암 옵 욘 미 나 합 습 학 슥 말 마 막 눅 요 행 롬 고전 고후 갈 엡 빌 골 살전 살후 딤전 딤후 딛 몬 히 약 벧전 벧후 요일 요이 요삼 유 계".split(" ");

// Wrapped Korean text can split just before a particle. Leave ambiguous boundaries for review.
const compact = (s: string) => s.normalize("NFC")
  .replace(/([가-힣])\n(?=(?:은|는|가|을|를|께로|에서|까|아|입니다|인가요)(?:[ .!?]|$))/g, "$1")
  .replace(/에\n서 /g, "에서 ")
  .replace(/\s+/g, " ").trim();
export function normalizePassage(s: string) {
  const match = /^([가-힣]+)\s*(\d{1,3})\s*:\s*(\d{1,3})(?:\s*[-–~〜]\s*(\d{1,3}))?$/.exec(compact(s));
  if (!match) return;
  const [, name, chapter, first, last] = match;
  const i = bibleBooks.findIndex(([book], index) => book === name || bookAbbreviations[index] === name);
  const bibleUrl = buildBibleLink(i + 1, Number(chapter));
  if (!bibleUrl || !Number(first) || (last && Number(last) < Number(first))) return;
  return { bibleUrl, passage: bibleBooks[i][0] + " " + chapter + ":" + first + (last ? "–" + last : "") };
}

function header(text: string) {
  const first = text.split("\n").slice(0, 6).join("\n");
  const combined = /^([^\n()]{1,120})\s*\(([^()\n]+:\s*\d+[^()\n]*)\)\s*$/m.exec(first);
  const title = (combined?.[1] || /^제목\s*[:：]\s*(.+)$/m.exec(first)?.[1] || "").replace(/^제목\s*[:：]\s*/, "").trim();
  const passage = combined?.[2] || /^(?:성경\s*)?본문\s*[:：]\s*(.+)$/m.exec(first)?.[1] || "";
  return { title, ...normalizePassage(passage) };
}

export function pdfDate(filename: string) {
  const ymd = /(?:^|\D)(20\d\d)[년./_ -]+\s*(\d{1,2})[월./_ -]+\s*(\d{1,2})(?!\d)/.exec(filename.normalize("NFC"))
    ?? /(?:^|\D)(20\d\d)(\d{2})(\d{2})(?!\d)/.exec(filename);
  const mdy = /(?:^|\D)(\d{1,2})[./_-](\d{1,2})[./_-](20\d\d)(?!\d)/.exec(filename)
    ?? /(?:^|\D)(\d{2})(\d{2})(20\d\d)(?!\d)/.exec(filename);
  const date = ymd ? ymd.slice(1) : mdy ? [mdy[3], mdy[1], mdy[2]] : [];
  return date.map(x => x.padStart(2, "0")).join("-");
}

const questionsHeading = /^(?:나눔\s*질문|적용하기|적용\s*질문)\s*[:：]?\s*/m;

function pdfSource(text: string) {
  // Some Chrome-printed Korean PDFs map the space glyph to U+0001 in PDF.js.
  const source = text.normalize("NFC").replaceAll("\u0001", " ").replace(/\r\n?/g, "\n").replace(/^[ \t]+|[ \t]+$/gm, "").trim();
  if (!source || source.length > 60000) throw new Error("pdfText");
  return source;
}

// For a two-file selection, use the guide's question section, never the OS file order.
export function identifySermonPdfs<T extends { text: string }>(first: T, second: T) {
  const firstGuide = questionsHeading.test(pdfSource(first.text));
  const secondGuide = questionsHeading.test(pdfSource(second.text));
  if (firstGuide === secondGuide) return;
  return firstGuide ? { manuscript: second, group: first } : { manuscript: first, group: second };
}

export function parseSermonPdf(text: string, mode: PdfMode) {
  const source = pdfSource(text);
  const metadata = header(source);
  if (mode === "manuscript") {
    if (!metadata.title || !metadata.passage || !metadata.bibleUrl || /^나눔\s*질문/m.test(source)) throw new Error("pdfFormat");
    return { mode, title: metadata.title, passage: metadata.passage, bibleUrl: metadata.bibleUrl, manuscript: source } as const;
  }
  const [teaching, ...questions] = source.split(questionsHeading);
  const markers = [...teaching.matchAll(/^(\d{1,2})[.)]\s*/gm)];
  if (!markers.length || markers.length > 12 || questions.length > 1) throw new Error("pdfFormat");
  const intro = teaching.slice(0, markers[0].index).split(/^도입(?:하기)?\s*[:：]?\s*/m)[1] ?? "";
  const reflections = markers.map((marker, i) => {
    const block = compact(teaching.slice(marker.index + marker[0].length, markers[i + 1]?.index));
    const sentence = /^(.+?[.!?。])(?:\s+|$)(.*)$/.exec(block);
    if (Number(marker[1]) !== i + 1 || !sentence || !sentence[2]) throw new Error("pdfFormat");
    const segments = reflectionParts(sentence[1]);
    const blanks = segments.filter(s => s.answer);
    // A complete sentence needs no answer. Quotes in its explanation stay in the note.
    if (blanks.length > 1 || segments.some(s => !s.answer && /[‘’']/.test(s.text))) throw new Error("pdfFormat");
    const text = segments.map(s => s.text).join("");
    const answer = blanks[0]?.text ?? "";
    if (text.length > 1500 || answer.length > 200 || sentence[2].length > 6000 ||
        (answer && (!answer.trim() || text.indexOf(answer) !== text.lastIndexOf(answer)))) throw new Error("pdfFormat");
    return { text, answer, note: sentence[2] };
  });
  const applications = (questions[0] || "").split(/\n(?=\d+[.)])/).map(compact).join("\n\n");
  const discussion = { introduction: compact(intro), reflections, applications };
  if (discussion.introduction.length > 6000 || applications.length > 6000 || reflectionDraft(reflections).body.length > 10000) throw new Error("pdfFormat");
  return { mode, ...metadata, discussion } as const;
}

export function reflectionDraft(points: Discussion["reflections"]) {
  const reflectionNotes = points.map(({ text, answer, note }, i) => ({
    text: (i + 1) + ". " + (answer ? text.replace(answer, () => "‘" + answer + "’") : text), note,
  }));
  return { body: reflectionNotes.map(row => row.text).join("\n\n"), reflectionNotes };
}

export function discussionRows(d: Discussion) {
  return [
    { ...newBulletinRow(discussionTitles.introduction), body: d.introduction },
    { ...newBulletinRow(discussionTitles.reflections), ...reflectionDraft(d.reflections) },
    { ...newBulletinRow(discussionTitles.applications), body: d.applications },
  ];
}

// Keep custom rows, attachments, order, IDs and translations of untouched fields.
export function mergeDiscussion(rows: BulletinRow[], candidates: BulletinRow[]) {
  const result = [...rows];
  const titles = Object.values(discussionTitles);
  for (const candidate of candidates) {
    const index = titles.indexOf(candidate.title);
    const matches = result.filter(row => row.title.replace(/\s/g, "") === candidate.title);
    if (index < 0 || matches.length > 1) throw new Error("ambiguousDiscussion");
    const existing = matches[0];
    if (!existing) {
      const at = result.findIndex(row => titles.indexOf(row.title.replace(/\s/g, "")) > index);
      result.splice(at < 0 ? result.length : at, 0, candidate);
    } else {
      const updated = { ...existing, title: candidate.title, body: candidate.body, reflectionNotes: candidate.reflectionNotes };
      if (candidate.en) updated.en = { ...existing.en, ...candidate.en };
      result[result.indexOf(existing)] = updated;
    }
  }
  if (result.length > 50) throw new Error("tooManyRows");
  return result;
}

// Attaching a previously submitted original must not change the sermon or re-run AI.
export function matchesSermonOriginal(input: SermonInput, filename: string, text: string, mode: PdfMode) {
  const date = pdfDate(filename);
  if (date && date !== input.date) return false;
  const parsed = parseSermonPdf(text, mode);
  const same = (a: string, b: string) => a.normalize("NFC").replace(/\s/g, "") === b.normalize("NFC").replace(/\s/g, "");
  if (!parsed.title || !same(parsed.title, input.title) || !parsed.passage ||
      parsed.passage !== normalizePassage(input.passage)?.passage) return false;
  if (parsed.mode === "manuscript") return same(parsed.manuscript, input.manuscript);
  const guide = parsed.discussion;
  return same(guide.introduction, input.introduction) && same(guide.applications, input.applications) &&
    guide.reflections.length === input.reflections.length && guide.reflections.every((row, i) => {
      const current = input.reflections[i];
      return same(current.text, row.text) && same(current.note, row.note) && same(current.answer, row.answer);
    });
}
