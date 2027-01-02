import type { BulletinContent, BulletinRow } from "./bulletin-content";

export const sundayWorshipTime = "14:00";
const dayMs = 86400000;
const weekdays = "일월화수목금토";
export function calendarDate(year: number, month: number, day: number) {
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date.toISOString().slice(0, 10) : "";
}
export function calendarMonth(date: string, offset = 0) {
  const parsed = new Date(`${date.slice(0, 7)}-01T00:00:00Z`);
  parsed.setUTCMonth(parsed.getUTCMonth() + offset);
  return parsed.toISOString().slice(0, 10);
}
export function calendarDays(month: string) {
  const first = new Date(`${calendarMonth(month)}T00:00:00Z`);
  const start = first.getTime() - first.getUTCDay() * dayMs;
  return Array.from({ length: 42 }, (_, index) => new Date(start + index * dayMs).toISOString().slice(0, 10));
}
// Keyboard navigation follows the visible Sunday–Saturday calendar in UTC.
export function bulletinCalendarKeyboardDate(day: string, key: string): string | null {
  const date = new Date(`${day}T00:00:00Z`);
  const offset = key === "ArrowLeft" ? -1 : key === "ArrowRight" ? 1 :
    key === "ArrowUp" ? -7 : key === "ArrowDown" ? 7 :
    key === "Home" ? -date.getUTCDay() : key === "End" ? 6 - date.getUTCDay() : null;
  if (offset === null || !Number.isFinite(date.getTime())) return null;
  return new Date(date.getTime() + offset * dayMs).toISOString().slice(0, 10);
}
const pacificDay = new Intl.DateTimeFormat("en-CA", {
  timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit",
});
export function pacificCalendarToday(now = new Date()) {
  return pacificDay.format(now);
}

function implicitYear(month: number, reference: string) {
  const year = Number(reference.slice(0, 4));
  const delta = month - Number(reference.slice(5, 7));
  return year + (delta < -6 ? 1 : delta > 6 ? -1 : 0);
}

export function bulletinEventDates(row: BulletinRow, reference: string, month: string) {
  if (row.schedule) return [row.schedule.date];
  const dates = new Set<string>();
  // Eligibility dates and historical registration cutoffs are not event dates.
  const lines = `${row.title}\n${row.body}`.split(/\n/).filter(line =>
    !/^\s*(대상|자격|등록\s*기준|Eligibility)\s*[:：]/i.test(line));
  const scheduledWeekdays = new Set<number>();
  for (const line of lines.filter(value => /^\s*[월화수목금토일](?:요일|\s*[~～–—-])/.test(value))) {
    for (const match of line.matchAll(/([월화수목금토일])\s*[~～–—-]\s*([월화수목금토일])/g)) {
      const first = weekdays.indexOf(match[1]);
      const last = weekdays.indexOf(match[2]);
      for (let day = first; day <= (last < first ? last + 7 : last); day++) scheduledWeekdays.add(day % 7);
    }
    for (const match of line.matchAll(/([월화수목금토일])요일/g)) scheduledWeekdays.add(weekdays.indexOf(match[1]));
  }
  for (const line of lines) {
    const pattern = /(?<!\d)(?:(20\d{2})\s*(?:년\s*|[-/.]))?(\d{1,2})\s*(?:월\s*|[-/.])(\d{1,2})(?:\s*일)?(?:\s*[~～–—-]\s*(?:(?:(20\d{2})\s*(?:년\s*|[-/.]))?(\d{1,2})\s*(?:월\s*|[-/.]))?(\d{1,2})\s*일?)?(?!\d)/g;
    for (const match of line.matchAll(pattern)) {
      const year = Number(match[1]) || implicitYear(Number(match[2]), reference);
      const start = calendarDate(year, Number(match[2]), Number(match[3]));
      if (!start) continue;
      const endMonth = Number(match[5]) || Number(match[2]);
      const endYear = Number(match[4]) || year + (endMonth < Number(match[2]) ? 1 : 0);
      const end = match[6] ? calendarDate(endYear, endMonth, Number(match[6])) : start;
      if (!end || end < start) continue;
      const first = new Date(`${start}T00:00:00Z`).getTime();
      const last = new Date(`${end}T00:00:00Z`).getTime();
      if ((last - first) / dayMs > 366) continue;
      for (let time = first; time <= last; time += dayMs) {
        const eventDate = new Date(time);
        if (match[6] && scheduledWeekdays.size && !scheduledWeekdays.has(eventDate.getUTCDay())) continue;
        dates.add(eventDate.toISOString().slice(0, 10));
      }
    }
    for (const match of line.matchAll(/매주\s*([월화수목금토일])(?:요일)?/g)) {
      for (const date of calendarDays(month)) {
        if (date.slice(0, 7) === month.slice(0, 7) && new Date(`${date}T00:00:00Z`).getUTCDay() === weekdays.indexOf(match[1])) dates.add(date);
      }
    }
  }
  return [...dates].sort();
}

export function explicitAnnouncementTimes(source: string) {
  const times = new Set<string>();
  const pattern = /(?<!\d)(?:(오전|오후|새벽|아침|저녁|밤)\s*)?(\d{1,2})\s*(?::\s*(\d{2})(?!\d)|시(?:\s*(?:(\d{1,2})\s*분|(반)))?)(?:\s*(am|pm)\b)?/gi;
  for (const match of source.matchAll(pattern)) {
    const hour = Number(match[2]);
    const minute = Number(match[3] ?? match[4] ?? (match[5] ? 30 : 0));
    const period = match[1] ?? match[6]?.toLowerCase();
    if (hour > 23 || minute > 59 || (!period && hour > 0 && hour <= 12)) continue;
    const resolvedHour = period ? hour % 12 + (["오후", "저녁", "밤", "pm"].includes(period) ? 12 : 0) : hour;
    times.add(`${String(resolvedHour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`);
  }
  return times;
}

function singleAnnouncementSchedule(announcement: BulletinRow, reference: string) {
  const month = calendarMonth(reference);
  const dates = bulletinEventDates({ ...announcement, schedule: undefined }, reference, month);
  if (dates.length !== 1) return;
  const sentences = `${announcement.title}\n${announcement.body}`.split(/\n|(?<=[.!?])\s+/);
  const times = new Set<string>();
  for (const sentence of sentences) {
    if (/마감|접수\s*기한|등록\s*기준|\bdeadline\b/i.test(sentence)) continue;
    const mentioned = bulletinEventDates({ ...announcement, title: "", body: sentence, schedule: undefined }, reference, month);
    if (mentioned.length !== 1 || mentioned[0] !== dates[0]) continue;
    for (const time of explicitAnnouncementTimes(sentence)) times.add(time);
  }
  if (times.size === 1) return { date: dates[0], time: [...times][0], allDay: false };
}

function calendarIdentity(row: BulletinRow) {
  const normalize = (value: string) => value.normalize("NFKC").trim().replace(/\s+/g, " ");
  return [row.title, row.body, row.person].map(normalize);
}

export function bulletinCalendarRowKey(row: BulletinRow) {
  // Links can change from a landing page to a direct form without changing the event.
  return JSON.stringify([...calendarIdentity(row), ...(row.schedule ? [row.schedule.date, row.schedule.time, row.schedule.allDay] : [])]);
}

function occurrenceKey(row: BulletinRow) {
  return JSON.stringify([row.schedule?.sourceId, row.schedule?.date, ...calendarIdentity(row)]);
}

export function deduplicateCalendarRows(rows: BulletinRow[]) {
  // A range and a separate mention of one day can yield both a timed and a time-TBD row.
  const timed = new Set(rows.filter(row => row.schedule?.sourceId && row.schedule.time).map(occurrenceKey));
  const seen = new Set<string>();
  return rows.filter(row => {
    const schedule = row.schedule;
    if (schedule?.sourceId && !schedule.time && !schedule.allDay && timed.has(occurrenceKey(row))) return false;
    const key = bulletinCalendarRowKey(row);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

export function bulletinCalendarRows(content: BulletinContent, reference: string) {
  const calendar = content.sections.find(section => section.title === "캘린더");
  if (!calendar?.visible) return [];
  const announcements = content.sections.find(section => section.title === "광고" && section.visible)?.rows ?? [];
  const byId = new Map(announcements.map(row => [row.id, row]));
  const linkedCounts = new Map<string, number>();
  for (const row of calendar.rows) {
    const source = row.schedule?.sourceId;
    if (source) linkedCounts.set(source, (linkedCounts.get(source) ?? 0) + 1);
  }
  const inferred = announcements.filter(row => !linkedCounts.has(row.id) && /\d{1,2}\s*월\s*\d|\d{1,2}[-/.]\d|매주/.test(`${row.title}\n${row.body}`));
  const scheduled = calendar.rows.filter(row => !row.id.startsWith("calendar-sheet-") && !announcements.some(item => `calendar-${item.id}` === row.id));
  return deduplicateCalendarRows([...inferred, ...scheduled.map(row => {
    if (!row.schedule) return row;
    const announcement = byId.get(row.schedule.sourceId);
    // Notices with several occurrences can have distinct entries and times for each session.
    if (!announcement || linkedCounts.get(announcement.id) !== 1) return row;
    if (row.title === announcement.title && row.body === announcement.body && !announcement.en?.title && !announcement.en?.body) return row;
    const timing = row.body !== announcement.body ? singleAnnouncementSchedule(announcement, reference) : undefined;
    const previous = timing ? singleAnnouncementSchedule(row, reference) : undefined;
    const changed = timing && (timing.date !== previous?.date || timing.time !== previous?.time);
    const en = row.en || announcement.en ? { ...row.en,
      ...(announcement.en?.title && { title: announcement.en.title }),
      ...(announcement.en?.body && { body: announcement.en.body }),
    } : undefined;
    return { ...row, title: announcement.title, body: announcement.body,
      ...(en && { en }), schedule: changed ? { ...row.schedule, ...timing } : row.schedule };
  })]);
}

export function sortBulletinEvents(rows: BulletinRow[]) {
  const order = (row: BulletinRow) => row.schedule?.allDay ? "0" : row.schedule?.time ? `1${row.schedule.time}` : "2";
  return rows.map((row, index) => ({ row, index })).sort((a, b) => order(a.row).localeCompare(order(b.row)) || a.index - b.index).map(item => item.row);
}
