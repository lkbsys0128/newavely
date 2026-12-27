import { completedAttendanceRange } from "./attendance-followup";
import { isAttendanceVisibleGroup } from "./group-filters";
import type { AttendanceRecordSummary } from "./types";

export type PastoralMember = {
  id: string;
  name: string;
  status: "active" | "care" | "new";
  group_id: string | null;
  groups: { name: string } | null;
  attendance_records: { status: AttendanceRecordSummary["status"]; attendance_events: { event_date: string } }[];
};

const priority = { present: 3, excused: 2, absent: 1 };
export type CareRow = { id: string; name: string; group: string | null; dates: string[] };
export type CareLists = Record<"care" | "absent" | "unknown", CareRow[]>;

export function pastoralLists(members: PastoralMember[], today: string) {
  const { start, end } = completedAttendanceRange(today, 4);
  const historyStart = completedAttendanceRange(today, 12).start;
  const recorded = new Map<string, Set<string>>();
  const lists: CareLists = { care: [], absent: [], unknown: [] };
  const roster = members.filter(m => (!m.group_id || (m.groups && isAttendanceVisibleGroup(m.groups))) &&
    (m.status !== "new" || m.group_id));

  const entries = roster.map(m => {
    const days = new Map<string, keyof typeof priority>();
    for (const record of m.attendance_records) {
      const date = record.attendance_events.event_date;
      if (date < historyStart || date > end) continue;
      const previous = days.get(date);
      if (!previous || priority[record.status] > priority[previous]) days.set(date, record.status);
      if (record.status === "present" && m.group_id && date >= start) {
        if (!recorded.has(m.group_id)) recorded.set(m.group_id, new Set());
        recorded.get(m.group_id)!.add(date);
      }
    }
    return { member: m, days };
  });

  for (const { member, days } of entries) {
    const person = { id: member.id, name: member.name, group: member.groups?.name ?? null };
    if (member.status === "care") lists.care.push({ ...person, dates: [] });
    const missing = [...days].filter(([date, status]) => date >= start && status === "absent").map(([date]) => date);
    if (missing.length >= 2) lists.absent.push({ ...person, dates: missing.sort() });

    // Silence is not an absence. Only flag dates after a known visit when this group recorded attendance.
    const firstVisit = [...days].filter(([, status]) => status === "present").map(([date]) => date).sort()[0];
    if (!firstVisit || !member.group_id) continue;
    const unknown = [...(recorded.get(member.group_id) ?? [])].filter(date => date > firstVisit && !days.has(date));
    if (unknown.length >= 2) lists.unknown.push({ ...person, dates: unknown.sort() });
  }
  for (const list of Object.values(lists)) {
    list.sort((a, b) => b.dates.length - a.dates.length || a.name.localeCompare(b.name, "ko"));
  }
  return lists;
}

const seattleDay = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" });

export function prayerWeek(rows: { received_at: string }[], today: string) {
  const days = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today + "T12:00:00Z");
    date.setUTCDate(date.getUTCDate() - 6 + index);
    return { date: date.toISOString().slice(0, 10), count: 0 };
  });
  for (const row of rows) {
    const date = seattleDay.format(new Date(row.received_at));
    const match = days.find(day => day.date === date);
    if (match) match.count++;
  }
  const total = days.reduce((sum, day) => sum + day.count, 0);
  // The inbox RPC returns the 20 newest requests plus one pagination sentinel.
  return { days, total, capped: total === 21 };
}
