import { bulletinCalendarRows, bulletinEventDates } from "./bulletin-calendar";
import { bulletinSections, safeBulletinUrl, validBulletinContent, type BulletinContent, type BulletinRow } from "./bulletin-content";
import { translatedBulletinRow, validTranslatedText } from "./bulletin-translation";
import type { CalendarEvent } from "./types";
import { validAnnouncementDate } from "./bulletin-announcement-priority";

export type BulletinCalendarSource = { date: string; rows: BulletinRow[] };
export type CalendarSourceEvent = Pick<CalendarEvent, "id" | "eventDate" | "title" | "description">;
export type CommunityCalendarEvent<T extends CalendarSourceEvent = CalendarEvent> = { id: string; eventDate: string; title: string; englishTitle?: string; description: string; time: string; allDay: boolean; bulletin: boolean; manual?: T; url: string; isSundayWorship: boolean; location?: { ko: string; en: string } };
const normalize = (value: string) => {
  const title = value.normalize("NFKC").toLocaleLowerCase().replace(/[\s·ㆍ:：\-–—()[\]]/g, "");
  return /^(?:뉴웨이브|newave)?(?:주일예배|sundayworship)$/.test(title) ? "주일예배" : title;
};

export function publicBulletinCalendarSource(value: unknown): BulletinCalendarSource | null {
  if (!value || typeof value !== "object") return null;
  const snapshot = value as Record<string, unknown>;
  if (snapshot.published === false || !validAnnouncementDate(snapshot.event_date)) return null;
  const content = publicBulletinContent(snapshot.content);
  return content ? { date: snapshot.event_date, rows: bulletinCalendarRows(content, snapshot.event_date) } : null;
}

export function publicBulletinContent(value: unknown): BulletinContent | null {
  if (!value || typeof value !== "object") return null;
  const content = value as Record<string, unknown>;
  if (!Array.isArray(content.sections)) return null;
  // Public RPCs omit hidden sections. Rebuild only the validation envelope, never drafts.
  const sourceSections = content.sections;
  const sections = bulletinSections.map(title => sourceSections.find((section: unknown) =>
    Boolean(section && typeof section === "object" && (section as { title?: unknown; visible?: unknown }).title === title
      && (section as { visible?: unknown }).visible === true)) ?? { title, visible: false, rows: [] });
  const titleEn = validTranslatedText(content.titleEn, 120) ? content.titleEn : undefined;
  const envelope = { time: content.time, titleEn, sections };
  return validBulletinContent(envelope) ? envelope : null;
}

export function mergeCommunityCalendarEvents<T extends CalendarSourceEvent>(manual: T[], source: BulletinCalendarSource | null, month: string, locale: "ko" | "en" | "both" = "ko"): CommunityCalendarEvent<T>[] {
  const imported = (source?.rows ?? []).flatMap(row => bulletinEventDates(row, source!.date, month).filter(date => date.slice(0, 7) === month.slice(0, 7)).map(date => ({ row, date })));
  const knownTimes = new Map<string, Set<string>>();
  for (const { row, date } of imported) {
    const key = `${date}:${normalize(row.title)}`;
    if (row.schedule?.time) knownTimes.set(key, new Set([...(knownTimes.get(key) ?? []), row.schedule.time]));
  }
  const result: Array<CommunityCalendarEvent<T> & { canonical: string }> = [];
  for (const event of manual.filter(event => event.eventDate.slice(0, 7) === month.slice(0, 7))) {
    const time = event.description.match(/\b([01]\d|2[0-3]):[0-5]\d\b/)?.[0] ?? "";
    const canonical = normalize(event.title);
    if (result.some(item => item.eventDate === event.eventDate && item.canonical === canonical && item.time === time)) continue;
    result.push({ id: event.id, eventDate: event.eventDate, title: event.title, canonical, description: event.description, time, allDay: false, bulletin: false, manual: event, url: "", isSundayWorship: canonical === "주일예배" });
  }
  // Explicit times take precedence over an undated-time announcement for the same event.
  imported.sort((a, b) => Number(Boolean(b.row.schedule?.time)) - Number(Boolean(a.row.schedule?.time)));
  for (const { row, date } of imported) {
    const canonical = normalize(row.title);
    const time = row.schedule?.time ?? "";
    const times = knownTimes.get(`${date}:${canonical}`);
    if (!time && times?.size) continue;
    const previous = result.find(item => item.eventDate === date && item.canonical === canonical && (item.time === time || ((!item.time || !time) && (times?.size ?? 0) <= 1)));
    const translated = translatedBulletinRow(row, locale === "en" ? "en" : "ko");
    // Only scheduled rows use the person field as a venue, not inferred announcements.
    const location = locale === "both" && row.schedule && row.person.trim()
      ? { ko: row.person.trim(), en: translatedBulletinRow(row, "en").person.trim() } : undefined;
    if (previous) {
      previous.location ??= location;
      previous.bulletin = true; previous.time ||= time; previous.description ||= translated.body; previous.url ||= safeBulletinUrl(row.url);
      continue;
    }
    result.push({ id: `bulletin-${date}-${row.id}`, eventDate: date, title: translated.title, location,
      ...(locale === "both" ? { englishTitle: translatedBulletinRow(row, "en").title } : {}),
      canonical, description: translated.body, time, allDay: row.schedule?.allDay ?? false, bulletin: true, url: safeBulletinUrl(row.url), isSundayWorship: canonical === "주일예배" });
  }
  return result.sort((a, b) => a.eventDate.localeCompare(b.eventDate) || (a.allDay ? "00:00" : a.time || "99:99").localeCompare(b.allDay ? "00:00" : b.time || "99:99") || a.title.localeCompare(b.title)).map(({ canonical, ...event }) => { void canonical; return event; });
}
