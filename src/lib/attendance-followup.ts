import type { AttendanceEvent, AttendanceRecordSummary, Member } from "./types";

export const attendanceReasonCategories = ["health", "work", "family", "travel", "other"] as const;
export type AttendanceReasonCategory = typeof attendanceReasonCategories[number];
export type AttendanceReasonFilter = AttendanceReasonCategory | "unclassified";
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
    let present = 0;
    let unconfirmed = 0;
    let streak = 0;
    let streakOpen = true;
    const excuses: { date: string; title: string; category: AttendanceReasonFilter; text: string }[] = [];
    for (const unit of units) {
      const matched = unit.ids.map((id) => records.get(id)).filter((record): record is AttendanceRecordSummary => !!record);
      if (matched.some((record) => record.status === "present")) {
        present += 1;
        streakOpen = false;
        continue;
      }
      const excused = matched.filter((record) => record.status === "excused");
      if (!excused.length) {
        unconfirmed += 1;
        if (streakOpen) streak += 1;
        continue;
      }
      streakOpen = false;
      const notes = excused.map(({ note }) => attendanceNote(note));
      const note = notes.find(({ category }) => category) ?? notes.find(({ text }) => text);
      excuses.push({ date: unit.date, title: unit.title, category: note?.category ?? "unclassified", text: note?.text ?? "" });
    }
    const rate = units.length ? Math.round(present * 100 / units.length) : null;
    return { member, present, total: units.length, rate, streak, unconfirmed, excuses };
  });
}
