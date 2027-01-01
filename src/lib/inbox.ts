import type { MessageKey } from "./i18n";

export const topics = {
  bulletin: "inboxPublications", prayer: "inboxMeetings", duty: "inboxAssignments",
  access: "inboxAccess", admin: "inboxAdmin",
} as const satisfies Record<string, MessageKey>;
export type Topic = keyof typeof topics;
export const ministryTopics = {
  group: "inboxGroups", family: "inboxFamilies", worship: "inboxPreparation", system: "inboxSystem",
} as const satisfies Record<string, MessageKey>;
export type MinistryTopic = keyof typeof ministryTopics;
export type InboxTopic = Topic | MinistryTopic;

const destinations = {
  prayerTurnRequest: ["inboxPrayerTurnRequest", "/space/rotations?kind=prayer"],
  qtTurnRequest: ["inboxQtTurnRequest", "/space/rotations?kind=qt"],
  prayerTurnDeclined: ["inboxPrayerTurnDeclined", "/space/rotations?kind=prayer"],
  qtTurnDeclined: ["inboxQtTurnDeclined", "/space/rotations?kind=qt"],
  bulletin: ["inboxBulletin", "/bulletin"],
  prayerTurn: ["inboxPrayerTurn", "/space/rotations?kind=prayer"],
  prayerTurnChanged: ["inboxPrayerTurnChanged", "/space/rotations?kind=prayer"],
  qtTurn: ["inboxQtTurn", "/space/rotations?kind=qt"],
  qtTurnChanged: ["inboxQtTurnChanged", "/space/rotations?kind=qt"],
  worshipDuty: ["inboxWorshipDuty", "/bulletin"],
  prayer: ["inboxPrayer", "/prayer"],
  prayerDuty: ["inboxPrayerDuty", "/prayer"],
  request: ["inboxRequest", "/permissions#role-management"],
  link: ["inboxLink", "/permissions#link-requests"],
  feedback: ["inboxFeedback", "/feedback#feedback-list"],
  granted: ["inboxGranted", "/permissions#my-access"],
  approved: ["inboxApproved", "/permissions#my-access"],
  rejected: ["inboxRejected", "/permissions#my-access"],
  revoked: ["inboxRevoked", "/permissions#my-access"],
  groupArrival: ["inboxGroupArrival", "/community?kind=group"],
  familyArrival: ["inboxFamilyArrival", "/new-family"],
  sermonReady: ["inboxSermonReady", "/worship"],
  musicNeeded: ["inboxMusicNeeded", "/worship"],
  adsReady: ["inboxAdsReady", "/worship"],
  scriptReady: ["inboxScriptReady", "/worship"],
  sourceError: ["inboxSourceError", "/worship"],
  prayerFailed: ["inboxPrayerFailed", "/prayer#prayer-usage"],
  bulletinFailed: ["inboxBulletinFailed", "/bulletin"],
  prayerUsage: ["inboxPrayerUsage", "/prayer#prayer-usage"],
} as const satisfies Record<string, [MessageKey,string]>;

export type InboxItem = {
  id: string; kind: keyof typeof destinations; important: boolean; read: boolean;
  date: string | null; at: string; prayerId: string | null;
};
export type Inbox = { items: InboxItem[]; muted: InboxTopic[]; manager: boolean; available: MinistryTopic[] };

export function inboxOptions(box: Inbox | null) {
  const common = (Object.keys(topics) as Topic[]).filter(key => key !== "admin" || box?.manager);
  return [...common, ...(Object.keys(ministryTopics) as MinistryTopic[]).filter(key => box?.available?.includes(key))];
}

export function inboxDestination(item: InboxItem) {
  const [label, path] = destinations[item.kind];
  const title = !item.important ? label : item.kind === "prayer" ? "inboxPrayerChanged" : "inboxBulletinChanged";
  const href = path === "/prayer" && item.prayerId ? path + "?id=" + encodeURIComponent(item.prayerId)
    : path === "/worship" && item.date ? path + "?date=" + encodeURIComponent(item.date) : path;
  return { title, href } as const;
}

export function inboxTime(value: string, locale: "ko" | "en") {
  return new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", hour12: true, minute: "2-digit",
  }).format(new Date(value));
}
