import { z } from "zod";
import type { Sermon } from "./sermons";
import { newBulletinRow, type BulletinRow } from "./bulletin-content";
import { validAnnouncementDate } from "./bulletin-announcement-priority";
import { deduplicateCalendarRows } from "./bulletin-calendar";

const pair = z.object({ ko: z.string().max(6000), en: z.string().max(8000) }).strict();
export const generationKind = z.enum(["sermon", "sharing", "announcements"]);
export type GenerationKind = z.infer<typeof generationKind>;
export const generationSchemas = {
  sermon: z.object({ title: z.string().min(1).max(120), passage: z.string().min(1).max(200), text: z.string().min(1).max(100000), warnings: z.array(z.string().max(500)).max(20) }).strict(),
  sharing: z.object({ introduction: pair, points: z.array(z.object({ text: pair, answer: pair, note: pair }).strict()).min(1).max(12), applications: pair, warnings: z.array(z.string().max(500)).max(20) }).strict(),
  announcements: z.object({ items: z.array(z.object({ sourceIds: z.array(z.string()).min(1).max(50), title: z.object({ ko: z.string().max(120), en: z.string().max(120) }).strict(), body: pair,
    events: z.array(z.object({ date: z.string(), time: z.string(), allDay: z.boolean() }).strict()).max(20),
  }).strict()).max(50), excludedSourceIds: z.array(z.string()).max(50), warnings: z.array(z.string().max(500)).max(20) }).strict(),
};
export type GenerationCandidate = { kind: GenerationKind; warnings: string[]; rows?: BulletinRow[]; events?: BulletinRow[]; excluded?: { title: string; body: string }[]; englishSermon?: { title: string; text: string }; scriptureEnglish?: string; context?: { sermonId?: string; version?: number; date: string }; preparedAt?: string };

export function hasExplicitAnnouncementTime(source: string, time: string) {
  for (const match of source.matchAll(/(?:(오전|오후|새벽|아침|저녁|밤)\s*)?(\d{1,2})\s*(?::\s*(\d{2})|시(?:\s*(\d{1,2})분)?)(?:\s*(am|pm))?/gi)) {
    const hour = Number(match[2]), minute = Number(match[3] ?? match[4] ?? 0);
    if (hour > 23 || minute > 59) continue;
    const period = match[1] ?? match[5]?.toLowerCase();
    if (!period && hour > 0 && hour <= 12) continue;
    const resolvedHour = period ? hour % 12 + (["오후", "저녁", "밤", "pm"].includes(period) ? 12 : 0) : hour;
    if (`${String(resolvedHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}` === time) return true;
  }
  return false;
}
function bilingualRow(title: string, titleEn: string, body: { ko: string; en: string }): BulletinRow {
  return { ...newBulletinRow(title), body: body.ko, en: { title: { source: title, value: titleEn }, body: { source: body.ko, value: body.en } } };
}
export function parseBulletinGeneration(kind: GenerationKind, raw: unknown, sourceRows: BulletinRow[] = []): GenerationCandidate {
  if (kind === "sermon") {
    const data = generationSchemas.sermon.parse(raw);
    return { kind, warnings: data.warnings, englishSermon: { title: data.title, text: data.text }, scriptureEnglish: data.passage };
  }
  if (kind === "sharing") {
    const data = generationSchemas.sharing.parse(raw);
    const paragraphs = (language: "ko" | "en") => data.points.map((point, index) => {
      const answer = point.answer[language]; const text = point.text[language];
      if (answer && !text.includes(answer)) throw new Error("invalid_answer");
      return `${index + 1}. ${answer ? text.replace(answer, `‘${answer}’`) : text}`;
    });
    const ko = paragraphs("ko"), en = paragraphs("en");
    if (ko.join("\n\n").length > 10000 || en.join("\n\n").length > 10000) throw new Error("too_large");
    const row = bilingualRow("묵상하기", "Reflection", { ko: ko.join("\n\n"), en: en.join("\n\n") });
    row.reflectionNotes = ko.map((text, i) => ({ text, note: data.points[i].note.ko }));
    row.en!.reflectionNotes = { source: JSON.stringify(row.reflectionNotes), value: en.map((text, i) => ({ text, note: data.points[i].note.en })) };
    return { kind, warnings: data.warnings, rows: [bilingualRow("도입", "Introduction", data.introduction), row, bilingualRow("적용하기", "Application", data.applications)] };
  }
  const data = generationSchemas.announcements.parse(raw);
  const sources = new Map(sourceRows.map(row => [row.id, row]));
  const used = new Set<string>(); const events: BulletinRow[] = [];
  const warnings = [...data.warnings];
  const excluded = data.excludedSourceIds.map(id => {
    if (!sources.has(id) || used.has(id)) throw new Error("invalid_source");
    used.add(id);
    const source = sources.get(id)!;
    return { title: source.title, body: source.body };
  });
  const rows = data.items.flatMap(item => {
    for (const id of item.sourceIds) { if (!sources.has(id) || used.has(id)) throw new Error("invalid_source"); used.add(id); }
    const source = sources.get(item.sourceIds[0])!;
    const urls = [...new Set(item.sourceIds.map(id => sources.get(id)!.url).filter(Boolean))];
    if (urls.length > 1) {
      warnings.push(`${source.title}: 서로 다른 첨부 링크가 합쳐져 원본 항목을 유지했습니다. / Different links were merged; original items retained for review.`);
      return item.sourceIds.map(id => ({ ...sources.get(id)! }));
    }
    const row = { ...bilingualRow(item.title.ko, item.title.en, item.body), id: source.id, url: urls[0] ?? "" };
    const itemEvents: BulletinRow[] = [];
    for (const [index, event] of item.events.entries()) {
      if (!validAnnouncementDate(event.date) || (event.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(event.time)) || (event.allDay && event.time)) {
        warnings.push(`${source.title}: 일정 날짜·시간을 확인하지 못해 달력에 넣지 않았습니다. / Unverified date or time omitted from calendar; review this announcement.`);
        continue;
      }
      let time = event.time;
      if (time && !hasExplicitAnnouncementTime(item.sourceIds.map(id => `${sources.get(id)!.title}\n${sources.get(id)!.body}`).join("\n"), time)) {
        time = "";
        warnings.push(`${source.title}: 오전·오후가 명확하지 않은 시간은 비워 두었습니다. / Unconfirmed time left blank; check AM/PM in the source.`);
      }
      itemEvents.push({ ...row, id: `generated-${source.id}-${index}`, schedule: { ...event, time, sourceId: source.id } });
    }
    events.push(...deduplicateCalendarRows(itemEvents));
    return [row];
  });
  // A missing summary must never remove its original announcement.
  for (const source of sourceRows) if (!used.has(source.id)) {
    rows.push({ ...source });
    warnings.push(`${source.title}: AI 요약이 없어 원본을 유지했습니다. 번역을 확인해주세요. / No AI summary; original retained. Translation needs review.`);
  }
  if (events.length > 50) throw new Error("incomplete_sources");
  return { kind, warnings, rows, events, excluded };
}
export function bulletinGenerationInput(kind: GenerationKind, sermon: Sermon, date: string, rows: BulletinRow[]) {
  if (kind === "announcements") return { date, announcements: rows.map(({ id, title, body, url }) => ({ id, title, body, url })) };
  if (kind === "sermon") return { title: sermon.data.title, passage: sermon.data.passage, manuscript: sermon.data.manuscript };
  return { title: sermon.data.title, passage: sermon.data.passage, introduction: sermon.data.introduction, reflections: sermon.data.reflections, applications: sermon.data.applications };
}
