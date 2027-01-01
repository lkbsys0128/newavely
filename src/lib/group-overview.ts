import { expectsAttendance } from "./member-participation";
import { isAttendanceVisibleGroup } from "./group-filters";
import { isAttendanceRosterMember } from "./member-filters";
import { attendancePeriodStart } from "./member-attendance-rates";
import { personalAttendanceDays, type AttendanceDay } from "./personal-attendance";
import type { AttendanceEvent, Group, Member } from "./types";

export const meetingKinds = ["주일 예배", "순모임"] as const;
export type Mark = Pick<AttendanceDay, "date" | "status">;

function trace(days: AttendanceDay[], kind: string, today: string, member: Member) {
  const marks = days.filter(day => day.title === kind).map(({date, status}) => ({date, status}));
  let streak = 0;
  for (const mark of marks) {
    if (mark.date === today && mark.status === "absent") continue;
    if (mark.status !== "absent") break;
    streak++;
  }
  return {
    present: marks.filter(mark => mark.status === "present" && expectsAttendance(member, mark.date)).length,
    total: marks.filter(mark => expectsAttendance(member, mark.date)).length,
    recent: marks.slice(0, 4).reverse(),
    streak: expectsAttendance(member, today) ? streak : 0,
  };
}

export function groupOverview(group: Group, members: Member[], events: AttendanceEvent[], today: string, weeks: number) {
  const start = attendancePeriodStart(today, weeks);
  const eligible = isAttendanceVisibleGroup(group);
  const roster = members.filter(member => member.groupId === group.id);
  const rows = roster.map(member => {
    if (!eligible || !isAttendanceRosterMember(member) || member.attendanceHistoryHidden) return { member, stats: null };
    const days = personalAttendanceDays(member, events, start, today);
    return { member, stats: meetingKinds.map(kind => trace(days, kind, today, member)) };
  });
  // A partial directory must never produce a misleading group percentage.
  const rates = eligible && !roster.some(member => member.attendanceHistoryHidden) ? meetingKinds.map((_, i) => {
    let total = 0, present = 0;
    for (const { stats } of rows) {
      if (!stats) continue;
      total += stats[i].total;
      present += stats[i].present;
    }
    return total ? Math.round(100 * present / total) : null;
  }) : null;
  return { group, rows, rates };
}
