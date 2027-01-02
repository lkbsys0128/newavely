import { z } from "zod";
import type { Sermon } from "./sermons";
import { reflectionDraft, type Discussion } from "./sermon-pdf";
import { reflectionParts } from "./bulletin-reflection";
import { newBulletinRow, type BulletinRow } from "./bulletin-content";
import { validAnnouncementDate } from "./bulletin-announcement-priority";
import { deduplicateCalendarRows, explicitAnnouncementTimes } from "./bulletin-calendar";
import { sermonNivReference } from "./sermon-scripture";

const pair = z.object({ ko: z.string().max(6000), en: z.string().max(8000) }).strict();
const summary = z.object({ ko: z.string().trim().min(1).max(6000), en: z.string().trim().min(1).max(8000) }).strict();
const sharingPoint = z.object({
  number: z.number().int().min(1).max(12),
  before: z.string().max(2000), answer: z.string().max(500), after: z.string().max(2000),
  note: summary,
}).strict();
export const generationKind = z.enum(["sermon", "sharing", "announcements"]);
export type GenerationKind = z.infer<typeof generationKind>;
export const generationSchemas = {
  sermon: z.object({ title: z.string().min(1).max(120), passage: z.string().min(1).max(200), text: z.string().min(1).max(100000), warnings: z.array(z.string().max(500)).max(20) }).strict(),
  sharing: z.object({ introduction: summary, points: z.array(sharingPoint).min(1).max(12),
    applications: z.string().trim().min(1).max(8000), warnings: z.array(z.string().max(500)).max(20) }).strict(),
  announcements: z.object({ items: z.array(z.object({ sourceIds: z.array(z.string()).min(1).max(50), title: z.object({ ko: z.string().max(120), en: z.string().max(120) }).strict(), body: pair,
    events: z.array(z.object({ date: z.string(), time: z.string(), allDay: z.boolean() }).strict()).max(20),
  }).strict()).max(50), excludedSourceIds: z.array(z.string()).max(50), warnings: z.array(z.string().max(500)).max(20) }).strict(),
};
export type GenerationCandidate = { kind: GenerationKind; warnings: string[]; rows?: BulletinRow[]; events?: BulletinRow[]; excluded?: { title: string; body: string }[]; englishSermon?: { title: string; text: string }; scriptureEnglish?: string; context?: { sermonId?: string; version?: number; date: string }; preparedAt?: string };

// Check explicit dollar amounts only. Other numeric details may change format in translation.
function dollarAmounts(text: string) {
  return new Set(Array.from(text.matchAll(/\$\s*(\d+(?:,\d{3})*(?:\.\d{1,2})?)/g),
    match => Number(match[1].replaceAll(",", ""))));
}

export function hasExplicitAnnouncementTime(source: string, time: string) {
  return explicitAnnouncementTimes(source).has(time);
}
function bilingualRow(title: string, titleEn: string, body: { ko: string; en: string }): BulletinRow {
  return { ...newBulletinRow(title), body: body.ko, en: { title: { source: title, value: titleEn }, body: { source: body.ko, value: body.en } } };
}
function englishReflection(point: z.infer<typeof sharingPoint>, hasBlank: boolean) {
  // Keep apostrophes inside the blank distinct from its closing quote.
  const answer = point.answer.trim().replace(/^(?:‘(.*)’|'(.*)'|“(.*)”|"(.*)")$/, "$1$2$3$4").trim().replace(/’/g, "'");
  const before = point.before.trim().replace(/'/g, "’");
  const after = point.after.trim().replace(/'/g, "’");
  if (Boolean(answer) !== hasBlank || (!hasBlank && (!before || after)) || answer.includes("‘")) throw new Error("invalid_answer");
  const sentence = before + (before && answer ? " " : "") + (answer ? `‘${answer}’` : "")
    + (after && !/^[.,!?;:’]/.test(after) ? " " : "") + after;
  const blanks = reflectionParts(sentence).filter(part => part.answer);
  if (/[\r\n]/.test(sentence) || blanks.length !== Number(hasBlank) || (hasBlank && blanks[0].text !== answer)) {
    throw new Error("invalid_answer");
  }
  return `${point.number}. ${sentence}`;
}

export function parseBulletinGeneration(kind: GenerationKind, raw: unknown, sourceRows: BulletinRow[] = [], source?: Discussion & Partial<Pick<Sermon["data"], "passage" | "bibleUrl">>): GenerationCandidate {
  if (kind === "sermon") {
    const data = generationSchemas.sermon.parse(raw);
    const niv = source?.passage ? sermonNivReference(source.passage, source.bibleUrl) : null;
    const warnings = source?.passage && !niv
      ? [...data.warnings, "NIV 링크를 만들 수 있도록 성경 본문 구절을 확인해주세요. / Review the scripture reference for the NIV link."]
      : data.warnings;
    return { kind, warnings, englishSermon: { title: data.title, text: data.text }, scriptureEnglish: niv?.reference ?? data.passage };
  }
  if (kind === "sharing") {
    const parsed = generationSchemas.sharing.safeParse(raw);
    if (!parsed.success) throw new Error("invalid_sharing");
    const data = parsed.data;
    if (!source || data.points.length !== source.reflections.length) throw new Error("invalid_sharing");
    const en = data.points.map((point, i) => {
      if (point.number !== i + 1) throw new Error("invalid_sharing");
      const { text, answer } = source.reflections[i];
      if (answer && !text.includes(answer)) throw new Error("invalid_answer");
      return englishReflection(point, Boolean(answer));
    });
    const ko = reflectionDraft(source.reflections);
    const body = en.join("\n\n");
    if (ko.body.length > 10000 || body.length > 10000) throw new Error("invalid_sharing");
    const row = bilingualRow("묵상하기", "Reflection", { ko: ko.body, en: body });
    row.reflectionNotes = ko.reflectionNotes.map(({ text }, i) => ({ text, note: data.points[i].note.ko }));
    row.en!.reflectionNotes = { source: JSON.stringify(row.reflectionNotes), value: en.map((text, i) => ({ text, note: data.points[i].note.en })) };
    return { kind, warnings: data.warnings, rows: [bilingualRow("도입", "Introduction", data.introduction), row,
      bilingualRow("적용하기", "Application", { ko: source.applications, en: data.applications })] };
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
    const originals = item.sourceIds.map(id => sources.get(id)!);
    const source = originals[0];
    const urls = [...new Set(originals.map(row => row.url).filter(Boolean))];
    if (urls.length > 1) {
      warnings.push(`${source.title}: 서로 다른 첨부 링크가 합쳐져 원본 항목을 유지했습니다. / Different links were merged; original items retained for review.`);
      return originals;
    }
    if (!item.title.ko.trim() || (originals.some(row => row.body.trim()) && !item.body.ko.trim())) {
      warnings.push(`${source.title} · 광고 문구가 비어 원본을 유지했습니다. / Empty notice. Original retained.`);
      return originals;
    }
    if (!item.title.en.trim() || (item.body.ko.trim() && !item.body.en.trim())) {
      warnings.push(`${source.title} · 영어 제목이나 본문이 빠졌습니다. / Check the missing English title or body.`);
    }
    const sourceText = originals.map(row => `${row.title}\n${row.body}`).join("\n");
    const amounts = dollarAmounts(sourceText);
    const changedAmount = (["ko", "en"] as const).some(lang => {
      const written = dollarAmounts(`${item.title[lang]}\n${item.body[lang]}`);
      return written.size !== amounts.size || [...amounts].some(amount => !written.has(amount));
    });
    if (changedAmount) warnings.push(`${source.title} · 한영 문구의 금액을 원문과 대조해 주세요. / Check dollar amounts in both languages against the source.`);
    const row = { ...bilingualRow(item.title.ko, item.title.en, item.body), id: source.id, url: urls[0] ?? "" };
    const itemEvents: BulletinRow[] = [];
    for (const [index, event] of item.events.entries()) {
      if (!validAnnouncementDate(event.date) || (event.time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(event.time)) || (event.allDay && event.time)) {
        warnings.push(`${source.title}: 일정 날짜·시간을 확인하지 못해 달력에 넣지 않았습니다. / Unverified date or time omitted from calendar; review this announcement.`);
        continue;
      }
      let time = event.time;
      if (time && !hasExplicitAnnouncementTime(sourceText, time)) {
        time = "";
        warnings.push(`${source.title}: 오전·오후가 명확하지 않은 시간은 비워 두었습니다. / Unconfirmed time left blank; check AM/PM in the source.`);
      }
      itemEvents.push({ ...row, id: `generated-${source.id}-${index}`, schedule: { ...event, time, sourceId: source.id } });
    }
    events.push(...deduplicateCalendarRows(itemEvents));
    return [row];
  });
  // A missing notice must never remove its original announcement.
  for (const source of sourceRows) if (!used.has(source.id)) {
    rows.push({ ...source });
    warnings.push(`${source.title}: AI 문구가 없어 원본을 유지했습니다. 번역을 확인해주세요. / No generated notice. Original retained. Translation needs review.`);
  }
  if (events.length > 50) throw new Error("incomplete_sources");
  return { kind, warnings, rows, events, excluded };
}
export function bulletinGenerationInput(kind: GenerationKind, sermon: Sermon, date: string, rows: BulletinRow[]) {
  if (kind === "announcements") return { date, announcements: rows.map(({ id, title, body, url }) => ({ id, title, body, url })) };
  if (kind === "sermon") return { title: sermon.data.title, passage: sermon.data.passage, manuscript: sermon.data.manuscript };
  return { title: sermon.data.title, passage: sermon.data.passage, introduction: sermon.data.introduction,
    reflections: sermon.data.reflections.map((point, i) => ({ ...point, number: i + 1 })), applications: sermon.data.applications };
}
