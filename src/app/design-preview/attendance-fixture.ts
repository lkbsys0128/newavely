import type { AttendanceManager } from "@/components/dashboard";

type AttendanceProps = Parameters<typeof AttendanceManager>[0];

export function makeAttendanceDesignFixture(state?: string, eventId?: string): AttendanceProps {
  const role = state === "welcome" || state === "staff" || state === "assistant" ? state : "admin";
  const latestDate = "2026-12-13";
  const attendanceEvents = [latestDate, "2026-12-06", "2026-11-29"].flatMap((eventDate, week) => [
    { id: `worship-${week}`, title: "주일 예배", eventDate },
    { id: `group-${week}`, title: "순모임", eventDate },
  ]);
  const selected = attendanceEvents.find((event) => event.id === eventId);
  const group = { id: "fixture-group", name: "예시 순", leaderMemberId: "fixture-1", leaderName: "김예시" };
  const names = state === "long-names"
    ? ["김예시", "남궁하늘사랑", "Alexandra Montgomery", "ChristopherAlexander"]
    : ["김예시", "박예시", "이예시", "긴 이름을 가진 검증용 멤버", "정예시"];
  const members: AttendanceProps["members"] = names.map((displayName, index) => ({
    id: `fixture-${index}`, displayName, name: displayName, authUserId: null, groupName: group.name, groupId: group.id,
    phone: "", address: "", notes: "", email: "", role: "member", status: "active",
    customFields: role === "welcome"
      ? { community_leader_role: ["clergy", "team_leader", "elder", "deaconess", "team_leader"][index] } : {},
    baptismStatus: "", present: index !== 1, careFollowups: [],
    attendanceHistory: attendanceEvents.filter((_, eventIndex) => (index + eventIndex) % 3 !== 2).map((event, eventIndex) => ({
      eventId: event.id, eventDate: event.eventDate, title: event.title,
      status: index === 1 && eventIndex === 0 ? "excused" : index === 0 && event.id === "group-0" ? "absent" : "present",
      note: (state === "long-names" || index === 1) && eventIndex === 0 ? "합성 데이터 · 가족 일정" : "",
      excuseStartDate: "", excuseEndDate: "",
    })),
  }));
  return {
    user: { id: "fixture-viewer", name: "미리보기 계정", email: "", role },
    members, groups: [group], attendanceDate: selected?.eventDate ?? latestDate,
    attendanceTitle: selected?.title ?? "주일 예배", attendanceEventId: selected?.id,
    attendanceEvents,
    attendanceExtraCounts: [{
      eventDate: latestDate, visitorCount: 4, newFamilyCount: 2, note: "", clergyCount: 0, teamLeaderCount: 0,
      updatedByMemberId: null, updatedAt: "",
    }],
  };
}
