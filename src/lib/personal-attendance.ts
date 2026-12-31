import { expectsAttendance } from "./member-participation";
import type { AttendanceEvent, AttendanceRecordSummary, Member } from "./types";

export type AttendanceDay = { key: string; date: string; title: string; status: AttendanceRecordSummary["status"] | "not-expected"; records: AttendanceRecordSummary[] };

export function personalAttendanceDays(member: Member, events: AttendanceEvent[], start: string, end: string): AttendanceDay[] {
  if (member.attendanceHistoryHidden) return [];
  const byEvent = new Map<string, AttendanceRecordSummary[]>();
  for (const record of member.attendanceHistory) byEvent.set(record.eventId, [...(byEvent.get(record.eventId) ?? []), record]);
  const days = new Map<string, AttendanceDay>();
  // Include historical records even when the event list is limited by the page loader.
  for (const event of [...events, ...member.attendanceHistory.map((record) => ({ id: record.eventId, eventDate: record.eventDate, title: record.title }))]) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(event.eventDate) || event.eventDate < start || event.eventDate > end) continue;
    const key = `${event.eventDate}:${event.title}`;
    const day: AttendanceDay = days.get(key) ?? { key, date: event.eventDate, title: event.title, status: "absent", records: [] };
    for (const record of byEvent.get(event.id) ?? []) {
      if (!day.records.some((item) => item.eventId === record.eventId && item.status === record.status)) day.records.push(record);
    }
    day.status = day.records.some((r) => r.status === "present") ? "present" : !expectsAttendance(member, event.eventDate) ? "not-expected" : day.records.some((r) => r.status === "excused") ? "excused" : "absent";
    days.set(key, day);
  }
  return [...days.values()].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}
