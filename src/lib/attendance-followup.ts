import { expectsAttendance } from "./member-participation";
import { attendancePeriodStart } from "./member-attendance-rates";
import type { AttendanceEvent, AttendanceRecordSummary, Member } from "./types";

export const attendanceReasonInputCategories = ["work", "family", "travel", "other"] as const;
export const attendanceReasonCategories = ["health", ...attendanceReasonInputCategories] as const;
export type AttendanceReasonCategory = typeof attendanceReasonCategories[number];
export type AttendanceReasonFilter = AttendanceReasonCategory | "unclassified";
type AttendanceFollowupReason = { date: string; title: string; category: AttendanceReasonFilter; text: string };
export type AttendanceFollowupDetails = {
  weeks: number;
  start: string;
  end: string;
  eventType: string;
  reasons: AttendanceFollowupReason[];
};
const storedLabels: Record<AttendanceReasonCategory, string> = {
  health: "건강", work: "직장·학업", family: "가정", travel: "여행·출장", other: "기타",
};

export function attendanceNote(note: string | null | undefined) {
  const value = note?.trim() ?? "";
  if (value === "Imported from 2026 annual attendance CSV") return { category: undefined, text: "" };
  const [heading, ...lines] = value.split(/\r?\n/);
  const category = attendanceReasonCategories.find((key) => heading === `[출석 사유: ${storedLabels[key]}]`);
  return { category, text: category ? lines.join("\n").trim() : value };
}

export function formatAttendanceNote(note: string | null, category?: AttendanceReasonCategory) {
  if (!category) return note;
  return [`[출석 사유: ${storedLabels[category]}]`, note].filter(Boolean).join("\n");
}

export function completedAttendanceRange(today: string, weeks: number) {
  const date = new Date(`${today}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() - 1);
  const end = date.toISOString().slice(0, 10);
  return { start: attendancePeriodStart(end, weeks), end };
}

export function makeAttendanceFollowupUnits(events: AttendanceEvent[]) {
  const units = new Map<string, { date: string; title: string; ids: string[] }>();
  for (const { eventDate: date, title, id } of events) {
    const key = date + ":" + title;
    const unit = units.get(key) ?? { date, title, ids: [] };
    unit.ids.push(id);
    units.set(key, unit);
  }
  return [...units.values()].sort((a, b) => b.date.localeCompare(a.date) || a.title.localeCompare(b.title));
}

export function buildAttendanceFollowup(members: Member[], units: ReturnType<typeof makeAttendanceFollowupUnits>) {
  return members.filter((member) => !member.attendanceHistoryHidden).map((member) => {
    const records = new Map(member.attendanceHistory.map((record) => [record.eventId, record]));
    let total = 0;
    let present = 0;
    let absent = 0;
    let streak = 0;
    let streakOpen = true;
    const excuses: AttendanceFollowupReason[] = [];
    for (const unit of units) {
      if (!expectsAttendance(member, unit.date)) { streakOpen = false; continue; }
      total++;
      const matched = unit.ids.map((id) => records.get(id)).filter((record): record is AttendanceRecordSummary => !!record);
      if (matched.some((record) => record.status === "present")) {
        present += 1;
        streakOpen = false;
        continue;
      }
      const excused = matched.filter((record) => record.status === "excused");
      if (!excused.length) {
        absent += 1;
        if (streakOpen) streak += 1;
        continue;
      }
      streakOpen = false;
      const notes = excused.map(({ note }) => attendanceNote(note));
      const note = notes.find(({ category }) => category) ?? notes.find(({ text }) => text);
      excuses.push({ date: unit.date, title: unit.title, category: note?.category ?? "unclassified", text: note?.text ?? "" });
    }
    const rate = total ? Math.round(present * 100 / total) : null;
    return { member, present, total, rate, streak, absent, excuses };
  });
}
