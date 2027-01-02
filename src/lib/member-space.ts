export type Actor = { account: string; member: string };
export type Viewer = Actor | "guest" | "pending";
export type Session = {
  source: string;
  kind: "prayer" | "group" | "worship";
  scope: string | null;
  label: string | null;
  date: string;
  session: string | null;
  today: boolean;
  until: string | null;
  manager: boolean;
  board?: boolean;
  canCancel?: boolean;
  closesAt?: string | null;
  eligible: boolean;
  confirmed: boolean;
  restoreAvailable?: boolean;
  attendanceClosed?: boolean;
  sharingClosed?: boolean;
  state: "waiting" | "open" | "limited" | "closed" | "revoked" | "cancelled";
};
export type GroupMember = { name: string; avatar: unknown; self: boolean; leader: boolean };
export type GroupPrayer = Pick<GroupMember, "name" | "avatar"> & {
  id: string; revision: string | null; body: string; until: string;
};
export type GroupPrayers = { groupName?: string; scope?: string; now?: string; items: GroupPrayer[] };
export type Sessions = { groupName: string | null; groupMembers?: GroupMember[]; items: Session[] };
export type Note = {
  applications?: import("./sermon-applications").Application[];
  prayer?: boolean;
  edition: string;
  date: string;
  title: string;
  body: string;
  current: boolean;
  revision: string | null;
};
export type Summary = Pick<Note, "edition" | "date" | "title" | "prayer"> & { excerpt?: string };
export type Topic = {
  name: string;
  avatar?: unknown;
  body: string | null;
  mine: boolean;
  revision: string | null;
  member?: string | null;
  managed?: boolean;
};
export const prayerHistoryKinds = ["prayer", "group"] as const;
export const noteHistoryKinds = ["all", "sermon", "reflection"] as const;
export type PrayerHistoryKind = (typeof prayerHistoryKinds)[number];
export type NoteHistoryKind = (typeof noteHistoryKinds)[number];
export function noteArchivePath(kind: NoteHistoryKind = "all") {
  return kind === "all" ? "/space/notes" : "/space/notes?kind=" + kind;
}
export const prayerHistoryPageSize = 8;
export type PrayerHistory = {
  counts: Record<PrayerHistoryKind, number>;
  items: { session: string; date: string; groupName: string | null; body: string; groupRevision?: string }[];
  more: boolean;
};
export type Visit = { date: string; title: string | null; status: "present" | "absent" | "excused" };

export function visitTitle(title: Visit["title"], t: (key: "mxPrayer" | "mxWorship" | "mxGroupEvent") => string) {
  if (!title) return t("mxPrayer");
  if (title === "순모임") return t("mxGroupEvent");
  if (title === "주일 예배") return t("mxWorship");
  return title;
}
export const noteActions = ["current", "reflection", "note", "archive", "filtered_archive", "recent", "save", "delete"];
export function isHistoryMonth(value: unknown) {
  return value == null || (typeof value === "string" && value.length === 7 && /^(?!0000)[0-9]{4}-(0[1-9]|1[0-2])$/.test(value));
}
export const worshipActions = ["worship_status", "worship_check"];
export const groupPrayerActions = ["group_prayers", "group_prayer_share", "group_prayer_delete"];
export const prayerAttendanceActions = [
  "prayer_attendance_view",
  "prayer_attendance_find",
  "prayer_attendance_grant",
  "prayer_attendance_revoke",
  "prayer_attendance_mark",
  "prayer_attendance_self",
  "prayer_attendance_remove",
];
export const spaceUuid = /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/;
export const meetingActions = [
  "sessions",
  "history",
  "open",
  "rotate",
  "revoke",
  "roster",
  "cancel",
  "restore_group",
  "check",
  "prayers",
  "board",
  "share_for",
  "share",
  "withdraw",
  "erase_closed",
];

// OAuth uses the existing callback URL. Only local, fixed contexts are accepted.
export function spaceReturnPath(value?: string) {
  if (value && /^\/praise\?date=20\d{2}-\d{2}-\d{2}$/.test(value)) return value;
  if (value === "/space/rotations" || value === "/space/rotations?kind=qt" || value === "/space/rotations?kind=prayer") return value;
  if (value === "/prayer#notes" || value === noteArchivePath("reflection") || value === noteArchivePath("sermon")) return value;
  return value &&
    /^\/(?:space(?:\/(?:notes|attendance|prayers))?|community(?:\?(?:kind=(?:group|prayer|worship)|(?:session|prayer|attendance)=[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}))?|bulletin\?date=\d{4}-\d{2}-\d{2}#notes)$/.test(
      value,
    )
    ? value
    : "/";
}
