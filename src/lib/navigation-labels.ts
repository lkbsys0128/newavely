import type { MessageKey } from "./i18n";

// Route names shared by the menu, current location, home and dock.
export const navMessageKeys: Record<string, MessageKey> = {
  "/space": "mxSpace", "/community": "mxCommunity", "/space/notes": "mxAllNotes",
  "/space/rotations": "mxRotations", "/space/prayers": "mxPrayers", "/space/attendance": "mxVisits",
  "/sermons": "sermons",
  "/pastoral": "pastoralTitle", "/pastoral/care": "pastoralCare",
  "/worship/announcements": "adsWorkspace", "/worship/announcements/templates": "adsTemplates",
  "/prayer-request": "pastoralPrayerNav",
  "/guide": "firstVisitGuide",
  "/worship": "wwOverview",
  "/worship/teams/music": "wwBand", "/worship/teams/service": "wwOps",
  "/worship/teams/welcome": "wwWelcomeTeam", "/worship/teams/groups": "wwGroupsTeam",
  "/worship/teams/admin": "wwAdminTeam",
  "/": "communityHomeTitle", "/operations/overview": "operationsOverview", "/profile": "profile", "/members": "members", "/new-family": "newcomers",
  "/groups": "navGroupsManage", "/attendance": "attendance", "/calendar": "calendar", "/prayer": "prayer",
  "/praise": "praiseTitle", "/bulletin": "bulletin", "/links": "navImportantLinks", "/feedback": "navSendFeedback", "/permissions": "navMyPermissions", "/audit": "audit",
};

export function navItemMessageKey(item: { href: string; messageKey?: MessageKey }): MessageKey | undefined {
  return item.messageKey ?? navMessageKeys[item.href];
}

export function worshipTeamPrepLabel(t: (key: MessageKey) => string, teamTitle: MessageKey) {
  return t("wwTeamPrepLink").replace("{team}", t(teamTitle));
}
