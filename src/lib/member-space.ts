export type Actor = { account: string; member: string };
export type Viewer = Actor | "guest" | "pending";
export type Session = {
  source: string;
  kind: "prayer" | "group";
  scope: string | null;
  label: string | null;
  date: string;
  session: string | null;
  today: boolean;
  until: string | null;
  manager: boolean;
  eligible: boolean;
  confirmed: boolean;
  state: "waiting" | "open" | "limited" | "closed" | "revoked" | "cancelled";
};
export type Sessions = { groupName: string | null; items: Session[] };
export type Note = {
  edition: string;
  date: string;
  title: string;
  body: string;
  current: boolean;
  revision: string | null;
};
export type Summary = Pick<Note, "edition" | "date" | "title"> & { excerpt?: string };
export type Topic = { name: string; body: string; mine: boolean; revision: string };
export type Visit = { date: string; title: string | null; status: "present" | "absent" | "excused" };
export const noteActions = ["current", "note", "archive", "recent", "save", "delete"];
export const meetingActions = [
  "sessions",
  "history",
  "open",
  "rotate",
  "revoke",
  "roster",
  "cancel",
  "check",
  "prayers",
  "share",
  "withdraw",
  "erase_closed",
];

// OAuth uses the existing callback URL. Only local, fixed contexts are accepted.
export function spaceReturnPath(value?: string) {
  return value &&
    /^\/(?:space(?:\/(?:notes|attendance|prayers))?|community(?:\?(?:kind=(?:group|prayer)|session=[a-f0-9-]{36}))?|bulletin\?date=\d{4}-\d{2}-\d{2}#notes)$/.test(
      value,
    )
    ? value
    : "/";
}
