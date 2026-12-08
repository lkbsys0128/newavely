export const scenarios = [[150, 5000], [300, 20000], [500, 50000], [1000, 100000]];

export function makeSyntheticFixture(memberCount, recordCount) {
  const roles = ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"];
  const groups = Array.from({ length: 7 }, (_, i) => ({ id: `group-${i}`, name: `Synthetic group ${i}`, leaderMemberId: `member-${i}` }));
  const events = Array.from({ length: Math.ceil(recordCount / memberCount) }, (_, i) => {
    const date = new Date("2026-12-06T12:00:00Z");
    date.setUTCDate(date.getUTCDate() - Math.floor(i / 2) * 7);
    return { id: `event-${i}`, eventDate: date.toISOString().slice(0, 10), title: i % 2 ? "순모임" : "주일 예배" };
  });
  const members = Array.from({ length: memberCount }, (_, i) => ({
    id: `member-${i}`, authUserId: `auth-${i}`, name: `Synthetic member ${i}`, displayName: `Synthetic member ${i}`,
    email: "", phone: "", address: "", notes: "", baptismStatus: "", groupId: groups[i % 7].id, groupName: groups[i % 7].name,
    role: roles[i % roles.length], status: i % 17 === 0 ? "inactive" : i % 19 === 0 ? "new" : i % 13 === 0 ? "care" : "active",
    customFields: { test_account: i === memberCount - 1 }, present: false, attendanceHistory: [], careFollowups: [],
  }));
  for (let i = 0; i < recordCount; i++) {
    const member = members[i % memberCount];
    const event = events[Math.floor(i / memberCount)];
    const status = i % 11 === 0 ? "excused" : i % 4 === 0 ? "absent" : "present";
    member.attendanceHistory.push({ eventId: event.id, eventDate: event.eventDate, title: event.title, status, note: "", excuseStartDate: "", excuseEndDate: "" });
    if (event.id === events[0].id) member.present = status === "present";
  }
  members.filter((_, i) => i % 20 === 0).forEach((member, i) => member.careFollowups.push({ id: `care-${i}`, status: "needed", note: "Synthetic only" }));
  return { members, groups, events,
    registrations: members.filter(m => m.status === "new").map(m => ({ requesterMemberId: m.id, status: "pending" })),
    audit: events.map(e => ({ action: "fixture.attendance", eventId: e.id })),
    bulletins: events.filter((_, i) => i % 2 === 0).slice(0, 12).map(e => ({ eventDate: e.eventDate, title: "Synthetic bulletin" })),
    prayers: events.filter((_, i) => i % 2 === 0).slice(0, 12).map(e => ({ eventDate: e.eventDate, entries: [] })),
  };
}
