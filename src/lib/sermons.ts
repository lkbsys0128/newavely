import { z } from "zod";
import { parseBibleLink } from "./bible-links";
import { validAnnouncementDate } from "./bulletin-announcement-priority";
import { type BulletinContent, type BulletinRow, newBulletinRow, withWorshipLabels } from "./bulletin-content";

export const sermonInputSchema = z.object({
  date: z.string().refine(validAnnouncementDate), title: z.string().trim().min(1).max(120),
  preacher: z.string().trim().min(1).max(120), passage: z.string().max(200),
  bibleUrl: z.string().max(2000).refine(value => !value || Boolean(parseBibleLink(value))),
  manuscript: z.string().max(60000), introduction: z.string().max(6000),
  reflections: z.array(z.object({ text: z.string().max(1500), answer: z.string().max(200), note: z.string().max(6000) }).strict()).max(12),
  applications: z.string().max(6000),
}).strict();
export type SermonInput = z.infer<typeof sermonInputSchema>;
export type Sermon = { id: string; version: number; state: "draft" | "ready"; data: SermonInput; updated_at: string };
export function upcomingSunday(today: string) {
  const date = new Date(`${today}T12:00:00Z`);
  if (!validAnnouncementDate(today)) throw new Error("invalid_date");
  date.setUTCDate(date.getUTCDate() + (7 - date.getUTCDay()) % 7);
  return date.toISOString().slice(0, 10);
}
export function emptySermon(today: string): SermonInput {
  return { date: upcomingSunday(today), title: "", preacher: "이사야 목사", passage: "", bibleUrl: "", manuscript: "", introduction: "", reflections: [{ text: "", answer: "", note: "" }], applications: "" };
}
export function sermonReady(data: SermonInput) {
  return Boolean(data.title.trim() && data.preacher.trim() && data.passage.trim() && parseBibleLink(data.bibleUrl)
    && data.manuscript.trim() && data.introduction.trim() && data.applications.trim()
    && data.reflections.length && data.reflections.every(row => row.text.trim() && row.note.trim() && (!row.answer || row.text.includes(row.answer))));
}
export function sermonWorshipRows(sermon: Sermon): BulletinRow[] {
  return [
    ["환영 및 광고", "", ""], ["경배와찬양", "뉴웨이브 찬양팀", ""], ["기도", "", ""],
    ["성경봉독", "인도자", sermon.data.passage], ["말씀", sermon.data.preacher, sermon.data.title],
    ["결단찬양", "다같이", ""], ["축도", "이사야 목사", ""], ["파송 찬양", "다같이", ""], ["예배 후 광고", "", ""],
  ].map(([title, person, body]) => withWorshipLabels({ ...newBulletinRow(title), person, body, standing: ["경배와찬양", "결단찬양", "축도"].includes(title), url: title === "성경봉독" ? sermon.data.bibleUrl : "" }));
}
export function applySermon(content: BulletinContent, sermon: Sermon): BulletinContent {
  const next = structuredClone(content);
  // Import source content without replacing participants already entered in this draft.
  const prior = next.sections[0].rows;
  next.sections[0].rows = sermonWorshipRows(sermon).map(row => {
    const match = prior.find(item => item.title === row.title);
    return match && !["말씀", "성경봉독"].includes(row.title) ? { ...row, person: match.person } : row;
  });
  next.sections[0].rows.push(...prior.filter(row => row.title.replace(/\s/g, "") === "다음주기도"));
  const paragraphs = sermon.data.reflections.map((row, i) => `${i + 1}. ${row.answer ? row.text.replace(row.answer, `‘${row.answer}’`) : row.text}`);
  next.sections[2].rows = [
    { ...newBulletinRow("도입"), body: sermon.data.introduction },
    { ...newBulletinRow("묵상하기"), body: paragraphs.join("\n\n"), reflectionNotes: paragraphs.map((text, i) => ({ text, note: sermon.data.reflections[i].note })) },
    { ...newBulletinRow("적용하기"), body: sermon.data.applications },
  ];
  next.sermonSource = { id: sermon.id, version: sermon.version, date: sermon.data.date, title: sermon.data.title };
  delete next.englishSermon;
  for (const section of next.sections) section.rows = section.rows.filter(row => row.title.trim().toLowerCase() !== "english sermon");
  return next;
}
