import type { Member } from "./types";
import { parseMemberAvatar } from "./member-avatar";

export type ProfileDirectoryRow = { id: string; name: string; group_id: string | null; group_name: string | null; profile_avatar: unknown };

export function mergeProfileDirectory(members: Member[], directory: ProfileDirectoryRow[]): Member[] {
  const existing = new Set(members.map(member => member.id));
  return [...members, ...directory.filter(row => !existing.has(row.id)).map((row): Member => ({
    id: row.id, authUserId: null, name: row.name, displayName: row.name,
    groupId: row.group_id, groupName: row.group_name ?? "미배정", role: "member", status: "active",
    phone: "비공개", email: "", address: "비공개", baptismStatus: "비공개", notes: "",
    customFields: { profile_avatar: parseMemberAvatar(row.profile_avatar) },
    present: false, attendanceHistory: [], attendanceHistoryHidden: true, careFollowups: [],
  }))];
}
