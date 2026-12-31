import { expectsAttendance } from "./member-participation";
import type { AttendanceEvent, Member } from "./types";

export type MemberAttendanceRate = { title: string; total: number; present: number; excused: number; absent: number; rate: number | null };

export function memberAttendanceRates(member: Member, events: AttendanceEvent[], start: string, end: string): MemberAttendanceRate[] | null {
  if (member.attendanceHistoryHidden) return null;
  const records = new Map<string, Set<string>>();
  for (const record of member.attendanceHistory) {
    const statuses = records.get(record.eventId) ?? new Set<string>();
    statuses.add(record.status); records.set(record.eventId, statuses);
  }
  return ["주일 예배", "순모임"].map((title) => {
    const dates = new Map<string, Set<string>>();
    for (const event of events) {
      if (event.title !== title || !/^\d{4}-\d{2}-\d{2}$/.test(event.eventDate)
        || event.eventDate < start || event.eventDate > end || !expectsAttendance(member, event.eventDate)) continue;
      const parsedDate = new Date(`${event.eventDate}T12:00:00Z`);
      if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== event.eventDate) continue;
      const statuses = dates.get(event.eventDate) ?? new Set<string>();
      for (const status of records.get(event.id) ?? []) statuses.add(status);
      dates.set(event.eventDate, statuses);
    }
    const values = [...dates.values()];
    const present = values.filter((value) => value.has("present")).length;
    const excused = values.filter((value) => !value.has("present") && value.has("excused")).length;
    const total = values.length;
    return { title, total, present, excused, absent: total - present - excused,
      rate: total ? Math.round(present / total * 100) : null };
  });
}

export function attendancePeriodStart(today: string, weeks: number): string {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - weeks * 7 + 1);
  return date.toISOString().slice(0, 10);
}
