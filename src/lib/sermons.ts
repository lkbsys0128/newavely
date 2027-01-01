import { cloneBulletinData } from "./browser-compat";
import { z } from "zod";
import { parseBibleLink } from "./bible-links";
import { discussionRows } from "./sermon-pdf";
import { validAnnouncementDate } from "./bulletin-announcement-priority";
import { type BulletinContent, type BulletinRow, congregationLabel, emptyBulletinContent, isPrayerRow, isScriptureRow, withWorshipLabels } from "./bulletin-content";
import { bulletinTitleSourceMatches } from "./bulletin-translation";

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
  return emptyBulletinContent().sections[0].rows.map(row => {
    if (isScriptureRow(row)) return { ...row, body: sermon.data.passage, url: sermon.data.bibleUrl };
    if (row.title === "말씀") return withWorshipLabels({ ...row, person: sermon.data.preacher, body: sermon.data.title, en: undefined });
    return row;
  });
}
export function applySermon(content: BulletinContent, sermon: Sermon): BulletinContent {
  const next = cloneBulletinData(content);
  // Import source content without replacing participants already entered in this draft.
  const prior = next.sections[0].rows;
  next.sections[0].rows = sermonWorshipRows(sermon).map(row => {
    if (row.title === "말씀" || isScriptureRow(row)) return row;
    const match = isPrayerRow(row) ? prior.find(isPrayerRow) : prior.find(item => bulletinTitleSourceMatches(item.title, row.title));
    if (!match) return row;
    const updated = withWorshipLabels({ ...row, person: match.person, en: undefined });
    if (match.en?.person?.source === updated.person && updated.person !== congregationLabel) {
      updated.en = { ...updated.en, person: match.en.person };
    }
    return updated;
  });
  next.sections[0].rows.push(...prior.filter(row => row.title.replace(/\s/g, "") === "다음주기도"));
  next.sections[2].rows = discussionRows(sermon.data);
  next.sermonSource = { id: sermon.id, version: sermon.version, date: sermon.data.date, title: sermon.data.title };
  delete next.englishSermon;
  for (const section of next.sections) section.rows = section.rows.filter(row => row.title.trim().toLowerCase() !== "english sermon");
  return next;
}
