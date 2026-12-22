import { bibleAvatars } from "@/lib/member-avatar";
import { seattleDate } from "@/lib/prayer-meetings";
import { sampleMembers } from "@/lib/sample-data";
import type { Member } from "@/lib/types";

export function makeGroupFixture(staff: boolean) {
  const names = ["김하늘", "이소망", "윤가람", "오하람", "강은혜", "정이든", "한빛", "유한결", "김새봄", "장하준", "최다온", "차서진", "서정원", "우지안", "이여름", "임주원", "송지우", "조가을", "이하늘", "유지혜", "이주현", "강지호"];
  const groups = ["소망순", "온유순", "사랑순", "기쁨순"].map((name, i) => ({
    id: "group-" + i, name, leaderName: names[i * 5], leaderMemberId: "test-" + (i * 5),
  }));
  const attendanceEvents = Array.from({length: 12}, (_, week) => {
    const day = new Date(seattleDate() + "T12:00:00Z");
    day.setUTCDate(day.getUTCDate() - day.getUTCDay() - 7 * week);
    const eventDate = day.toISOString().slice(0, 10);
    return ["주일 예배", "순모임"].map(title => ({id: eventDate + title, title, eventDate}));
  }).flat();
  const members = names.map((name, i): Member => {
    const group = groups[Math.floor(i / 5)];
    const hidden = staff && group !== groups[0];
    return {
      ...sampleMembers[0], name, displayName: name, id: "test-" + i, email: i + "@example.test",
      authUserId: i === 0 ? "design-preview" : null,
      role: i % 5 === 0 ? "staff" : i % 5 === 1 ? "assistant" : "member", status: "active",
      customFields: {profile_avatar: {kind:"preset", preset:bibleAvatars[(i + 2) % bibleAvatars.length].preset}},
      groupId: group?.id ?? null, groupName: group?.name ?? "", attendanceHistoryHidden: hidden,
      attendanceHistory: hidden ? [] : attendanceEvents.map(({id, title, eventDate}, j) => ({
        title, eventDate, eventId: id, note: "", excuseStartDate: "", excuseEndDate: "",
        status: (i === 3 && (j === 1 || j === 3)) || (i + j) % (6 + Math.floor(i / 5)) === 0
          ? "absent" : (i + j) % 11 === 0 ? "excused" : "present",
      })),
    };
  });
  return { groups, members, attendanceEvents };
}
