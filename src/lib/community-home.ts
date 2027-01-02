import { bulletinEventDates, calendarMonth, bulletinCalendarRows, pacificCalendarToday } from "./bulletin-calendar";
import {
  mergeCommunityCalendarEvents,
  publicBulletinContent,
  type BulletinCalendarSource,
  type CalendarSourceEvent,
} from "./community-calendar";
import { announcementStatus, validAnnouncementDate } from "./bulletin-announcement-priority";
import { translatedBulletinRow, translatedText } from "./bulletin-translation";
import { bulletinReaderSections, type BulletinRow } from "./bulletin-content";
import { bulletinApplications, hasBulletinSongs } from "./bulletin-week";
import type { RecommendationSource } from "./home-recommendation";
import { validPlan } from "./poster-plan";
import { suggest, type Theme } from "../app/worship/announcements/slide-design";
import type { Locale } from "./i18n";
import type { MemberStatusMessage } from "./types";

type LocalizedTitle = Record<Locale, string>;
type PublishedAnnouncement = Pick<BulletinRow, "id" | "title" | "announcementPriority" | "deadlineDate"> & {
  englishTitle: string;
  occurrences: { eventDate: string; time?: string }[];
  theme: Theme;
};

export type HomeBulletin = {
  date: string;
  time: string;
  title: LocalizedTitle;
  calendar: BulletinCalendarSource | null;
  announcements: PublishedAnnouncement[];
  recommendation: RecommendationSource | null;
};

export type HomeEvent = { isSundayWorship?: boolean; id: string; date: string; title: LocalizedTitle; time: string; allDay: boolean; location?: LocalizedTitle };
export type HomeAnnouncement = {
  id: string;
  title: LocalizedTitle;
  status: "important" | "today" | "deadline" | "event";
  theme: Theme;
  eventDate?: string;
  time?: string;
  deadline?: string;
};

// Extract once per cached public edition. A calendar entry must explicitly
// reference this announcement. Never guess an association by title or index.
function announcementDates(row: BulletinRow, calendar: BulletinRow[], day: string) {
  const linked = calendar.flatMap(item => item.schedule?.sourceId === row.id ? [item.schedule] : []);
  if (linked.length || row.schedule) {
    const dates = linked.length ? linked : row.schedule ? [row.schedule] : [];
    return dates.map(item => ({ eventDate: item.date, time: item.time || undefined }))
      .sort((a, b) => a.eventDate.localeCompare(b.eventDate) || (a.time || "99:99").localeCompare(b.time || "99:99"));
  }
  const copy = row.title + " " + row.body;
  if (/취소|연기|미정|cancelled|canceled|postponed/i.test(copy)) return [];
  const dates = bulletinEventDates(row, day, calendarMonth(day));
  if (copy.includes("매주")) dates.push(...bulletinEventDates(row, day, calendarMonth(day, 1)));
  return [...new Set(dates)].sort().map(eventDate => ({ eventDate }));
}

export function projectHomeBulletin(value: unknown): HomeBulletin | null {
  if (!value || typeof value !== "object") return null;
  const snapshot = value as Record<string, unknown>;
  if (snapshot.published !== true || !validAnnouncementDate(snapshot.event_date)) return null;
  const date = snapshot.event_date;
  const title = typeof snapshot.title === "string" ? snapshot.title.trim().slice(0, 120) : "";
  const content = publicBulletinContent(snapshot.content);
  const sections = content ? bulletinReaderSections(content) : [];
  const worship = sections.find(section => section.title === "예배 순서")?.rows ?? [];
  const sharing = sections.find(section => section.title === "말씀노트")?.rows ?? [];
  const sermon = worship.find(row => row.title === "말씀");
  const calendar = content ? { date, rows: bulletinCalendarRows(content, date) } : null;
  const announcements = content?.sections.find(section => section.title === "광고" && section.visible)?.rows ?? [];
  return {
    date,
    time: content?.time ?? "",
    recommendation: content ? {
      date,
      sharing: sharing.some(row => row.body.trim()),
      songs: worship.some(hasBulletinSongs),
      apply: sharing.some(row => bulletinApplications(row).length > 0),
      reflect: sharing.some(row => row.title === "묵상하기" && row.body.trim()),
    } : null,
    title: {
      ko: sermon?.body.trim().slice(0, 120) || title,
      en: (sermon && translatedBulletinRow(sermon, "en").body.trim().slice(0, 120)) || translatedText(title, content?.titleEn, "en"),
    },
    calendar,
    announcements: announcements
      .filter(row => row.title.trim())
      .map(row => ({
        id: row.id, title: row.title, englishTitle: translatedBulletinRow(row, "en").title,
        occurrences: announcementDates(row, calendar?.rows ?? [], date),
        theme: validPlan(row.poster) && row.poster.day === date ? row.poster.theme : suggest(row.title),
        announcementPriority: row.announcementPriority, deadlineDate: row.deadlineDate,
      })),
  };
}

export function homeAnnouncements(bulletin: HomeBulletin | null, today: string): HomeAnnouncement[] {
  if (!bulletin) return [];
  const through = homeCalendarThrough(today);
  const items: HomeAnnouncement[] = [];
  for (const row of bulletin.announcements) {
    const status = announcementStatus(row, today);
    // A pinned event expires only after its last date. An undated notice stays pinned.
    // An explicit registration deadline has its own lifetime, independent of body dates.
    const next = row.occurrences.find(item => item.eventDate >= today);
    if (status === "important" && row.occurrences.length && !next) continue;
    const occurrence = next && next.eventDate <= through ? next : undefined;
    if (status === "expired" || (status === "normal" && !occurrence)) continue;
    items.push({ id: row.id, title: { ko: row.title, en: row.englishTitle }, theme: row.theme,
      status: status === "normal" ? "event" : status, ...occurrence,
      deadline: status === "deadline" || status === "today" ? row.deadlineDate : undefined });
  }
  const rank = (item: HomeAnnouncement) => {
    if (item.status === "today") return 0;
    if (item.eventDate === today) return 1;
    if (item.status === "deadline") return 2;
    return item.status === "important" ? 3 : 4;
  };
  const order = (item: HomeAnnouncement) => item.deadline ?? item.eventDate ?? "";
  return items.sort((a, b) => rank(a) - rank(b) || order(a).localeCompare(order(b))).slice(0, 3);
}

function offsetDay(today: string, days: number) {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

export function homeCalendarThrough(today: string) {
  return offsetDay(today, 29);
}

// Only send this home's 30 Seattle calendar days to the client. Keep read failures distinct.
export function homeCommunityNotes(messages: MemberStatusMessage[] | null, today: string) {
  if (!messages?.length) return messages;
  const firstDay = offsetDay(today, -29);
  return messages.flatMap(message => {
    const updated = new Date(message.updatedAt);
    if (!Number.isFinite(updated.getTime())) return [];
    const day = pacificCalendarToday(updated);
    return day >= firstDay && day <= today ? [{ message, time: updated.getTime() }] : [];
  }).sort((a, b) => b.time - a.time).map(item => item.message);
}

export function homeUpcomingEvents(events: CalendarSourceEvent[], bulletin: BulletinCalendarSource | null, today: string, limit = 3): HomeEvent[] {
  const through = homeCalendarThrough(today);
  const upcoming: HomeEvent[] = [];
  for (const offset of [0, 1, 2]) {
    const month = calendarMonth(today, offset);
    if (month > through) break;
    for (const event of mergeCommunityCalendarEvents(events, bulletin, month, "both")) {
      if (event.eventDate < today || event.eventDate > through) continue;
      upcoming.push({
        id: event.id, date: event.eventDate, title: { ko: event.title, en: event.englishTitle ?? event.title },
        time: event.time, allDay: event.allDay, location: event.location,
        ...(event.isSundayWorship ? { isSundayWorship: true } : {}),
      });
      if (upcoming.length >= limit) return upcoming;
    }
  }
  return upcoming;
}
