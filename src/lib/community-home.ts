import { calendarMonth, bulletinCalendarRows } from "./bulletin-calendar";
import {
  mergeCommunityCalendarEvents,
  publicBulletinContent,
  type BulletinCalendarSource,
  type CalendarSourceEvent,
} from "./community-calendar";
import { announcementStatus, groupAnnouncements, validAnnouncementDate } from "./bulletin-announcement-priority";
import { translatedBulletinRow, translatedText } from "./bulletin-translation";
import type { BulletinRow } from "./bulletin-content";
import type { Locale } from "./i18n";

type LocalizedTitle = Record<Locale, string>;
type PublishedAnnouncement = Pick<BulletinRow, "id" | "title" | "announcementPriority" | "deadlineDate"> & {
  englishTitle: string;
};

export type HomeBulletin = {
  date: string;
  time: string;
  title: LocalizedTitle;
  calendar: BulletinCalendarSource | null;
  announcements: PublishedAnnouncement[];
};

export type HomeEvent = { id: string; date: string; title: LocalizedTitle; time: string; allDay: boolean; location?: LocalizedTitle };
export type HomeAnnouncement = {
  id: string;
  title: LocalizedTitle;
  status: "important" | "today" | "deadline";
  deadline?: string;
};

export function projectHomeBulletin(value: unknown): HomeBulletin | null {
  if (!value || typeof value !== "object") return null;
  const snapshot = value as Record<string, unknown>;
  if (snapshot.published !== true || !validAnnouncementDate(snapshot.event_date)) return null;
  const date = snapshot.event_date;
  const title = typeof snapshot.title === "string" ? snapshot.title.trim().slice(0, 120) : "";
  const content = publicBulletinContent(snapshot.content);
  const sermon = content?.sections.find(section => section.title === "예배 순서" && section.visible)?.rows.find(row => row.title === "말씀");
  const announcements = content?.sections.find(section => section.title === "광고" && section.visible)?.rows ?? [];
  return {
    date,
    time: content?.time ?? "",
    title: {
      ko: sermon?.body.trim().slice(0, 120) || title,
      en: (sermon && translatedBulletinRow(sermon, "en").body.trim().slice(0, 120)) || translatedText(title, content?.titleEn, "en"),
    },
    calendar: content ? { date, rows: bulletinCalendarRows(content, date) } : null,
    announcements: announcements
      .filter(row => row.title.trim() && (row.announcementPriority === "important" || row.announcementPriority === "deadline"))
      .map(row => ({
        id: row.id, title: row.title, englishTitle: translatedBulletinRow(row, "en").title,
        announcementPriority: row.announcementPriority, deadlineDate: row.deadlineDate,
      })),
  };
}

export function homeAnnouncements(bulletin: HomeBulletin | null, today: string): HomeAnnouncement[] {
  return groupAnnouncements(bulletin?.announcements ?? [], today).featured.flatMap(row => {
    const status = announcementStatus(row, today);
    if (status === "normal" || status === "expired") return [];
    return [{ id: row.id, title: { ko: row.title, en: row.englishTitle }, status, deadline: row.deadlineDate }];
  });
}

export function homeCalendarThrough(today: string) {
  const end = new Date(`${today}T12:00:00Z`);
  end.setUTCDate(end.getUTCDate() + 29);
  return end.toISOString().slice(0, 10);
}

export function homeUpcomingEvents(events: CalendarSourceEvent[], bulletin: BulletinCalendarSource | null, today: string): HomeEvent[] {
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
      });
      if (upcoming.length === 3) return upcoming;
    }
  }
  return upcoming;
}
