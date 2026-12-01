import type { Member } from "./types";

// Request/render-local only: never share attendance records across users.
export function indexAttendance(members: Member[]) {
  return new Map(members.map((member) => {
    const records = new Map<string, Member["attendanceHistory"][number]>();
    for (const record of member.attendanceHistory) {
      if (!records.has(record.eventId)) records.set(record.eventId, record);
    }
    return [member.id, records] as const;
  }));
}
