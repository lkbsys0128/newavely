import { teamPdfKinds } from "./sermon-originals";
import type { Duty } from "./worship-duties";
import type { IndividualKey } from "./permission-center";
import type { MessageKey } from "./i18n";
import { worshipTeamIds, type WorshipTeam } from "./worship-workspaces";
import { hasPermission, type Permission, type Role } from "./rbac";

const navSections = [
  ["quick", "navQuickLinks"],
  ["community", "navCommunity"],
  ["ministry", "navMinistry"],
  ["operations", "navOperations"],
  ["personal", "navPersonal"],
  ["resources", "navResources"],
] as const satisfies readonly (readonly [string, MessageKey])[];

export type NavItem = {
  href: string;
  label: string;
  messageKey?: MessageKey;
  explicitGrant?: IndividualKey;
  section: (typeof navSections)[number][0];
  requiredPermission?: Permission;
  hiddenForRoles?: Role[];
  public?: boolean;
  feature?: "memberExperience";
  duties?: readonly Duty[];
  worshipTeams?: readonly WorshipTeam[];
  sharedWorship?: boolean;
  worshipOverview?: boolean;
};

const registry: NavItem[] = [
  { href: "/", label: "홈", section: "quick", public: true },
  { href: "/bulletin", label: "주보", section: "quick", public: true },
  { href: "/prayer", label: "오늘의 기도회", section: "quick", public: true },
  { href: "/calendar", label: "캘린더", section: "quick" },
  { href: "/worship", label: "이번 주 예배 준비", section: "ministry", requiredPermission: "roles:manage" },
  { href: "/sermons", label: "설교 자료", section: "ministry", requiredPermission: "roles:manage" },
  { href: "/pastoral", label: "목회실", section: "ministry", explicitGrant: "pastoral" },
  { href: "/operations/overview", label: "공동체 현황", section: "operations", hiddenForRoles: ["member"] },
  { href: "/attendance", label: "출석", section: "operations", requiredPermission: "attendance:read" },
  { href: "/groups", label: "순 관리", section: "operations", requiredPermission: "groups:read", hiddenForRoles: ["assistant", "welcome", "member"] },
  { href: "/members", label: "멤버", section: "operations", requiredPermission: "members:read", hiddenForRoles: ["assistant", "welcome", "member"] },
  { href: "/new-family", label: "새가족", section: "operations", requiredPermission: "new-family:read" },
  { href: "/profile", label: "내 프로필", section: "personal" },
  { href: "/permissions", label: "내 권한·요청", section: "personal" },
  { href: "/audit", label: "감사 로그", section: "operations", requiredPermission: "roles:manage" },
  { href: "/prayer-request", label: "중보기도 요청", section: "resources", public: true },
  { href: "/guide", label: "처음 이용 안내", section: "resources", public: true },
  { href: "/links", label: "중요 링크", section: "resources", requiredPermission: "links:read", public: true },
  { href: "/feedback", label: "피드백 보내기", section: "resources" },
  { href: "/community", label: "공동체", section: "community", public: true, feature: "memberExperience" },
  { href: "/space", label: "나의 공간", section: "personal", public: true, feature: "memberExperience" },
  { href: "/praise", label: "찬양 플레이리스트", section: "community" },
];

export const navItems = registry.filter(item => !item.feature);

export function getVisibleNavItems(role: Role | null, access: readonly IndividualKey[] = [], memberExperience = false,
  assignedTeams: readonly WorshipTeam[] = [], duties: readonly Duty[] = [], sharedWorship = false,
) {
  const availableItems = memberExperience ? registry : navItems;
  if (!role) return availableItems.filter((item) => item.public);

  return availableItems.flatMap<NavItem>((item) => {
    if (item.hiddenForRoles?.includes(role)) return [];
    if (item.href === "/pastoral" && role === "owner") return [item];
    if (item.explicitGrant) return access.includes(item.explicitGrant) ? [item] : [];
    if (item.href === "/permissions" && hasPermission(role, "roles:manage")) {
      return [{ ...item, label: "권한 관리", messageKey: "navPermissionsManage", section: "operations" }];
    }
    if (item.href === "/worship" && (role === "leader" || access.some(key =>
      ["ministryLead","sermons","bulletin","publish","sheetSync"].includes(key)))) return [item];
    if (item.href === "/sermons" && (access.includes("sermons") || teamPdfKinds(assignedTeams).length)) return [item];
    if (item.href === "/attendance" && (access.includes("attendanceCheck") || access.includes("attendanceManage"))) return [item];
    if (item.href === "/new-family" && access.includes("newFamily")) return [item];
    if (!item.requiredPermission || hasPermission(role, item.requiredPermission)) return [item];
    if (item.href === "/worship" && (assignedTeams.length || duties.length || sharedWorship || access.includes("pastoral"))) {
      return [{ ...item, worshipTeams: assignedTeams, ...(access.includes("pastoral") && { worshipOverview: true }),
        ...(assignedTeams.length || sharedWorship ? { sharedWorship: true } : {}), ...(duties.length && { duties }) }];
    }
    return [];
  });
}

export function visibleWorshipTeams(item?: NavItem): readonly WorshipTeam[] {
  return item?.href === "/worship" ? item.worshipTeams ?? worshipTeamIds : [];
}

export function groupNavItems(items: readonly NavItem[]) {
  const distinct = new Map(items.map(item => [item.href, item]));
  return navSections.map(([id, label]) => ({
    id, label, items: [...distinct.values()].filter(item => item.section === id),
  })).filter(section => section.items.length > 0);
}

export function getActiveNavHref(pathname: string, items: readonly NavItem[]) {
  let bestMatch = "";
  for (const { href } of items) {
    if ((pathname === href || (href !== "/" && pathname.startsWith(`${href}/`))) && href.length > bestMatch.length) {
      bestMatch = href;
    }
  }
  return bestMatch;
}

/** Rank only destinations that the existing permission-filtered navigation exposes.
 * Work priorities are role defaults, never permission grants or tracking of visits. */
const workflowMessages = {
  "/worship": "wwWeeklyPrep",
  "/operations/overview": "operationsOverview",
  "/attendance": "attendance",
  "/groups": "navGroupsManage",
  "/members": "members",
  "/new-family": "newcomers",
  "/pastoral": "pastoralTitle",
  "/sermons": "sermons",
  "/prayer": "prayer",
  "/calendar": "calendar",
  "/community": "mxCommunity",
  "/links": "mxLinks",
} as const satisfies Record<string, MessageKey>;
type WorkflowPath = keyof typeof workflowMessages;
const workPriorities = {
  owner: ["/worship", "/operations/overview", "/members", "/attendance", "/groups", "/new-family", "/pastoral", "/sermons"],
  admin: ["/worship", "/operations/overview", "/members", "/attendance", "/groups", "/new-family", "/sermons", "/pastoral"],
  leader: ["/attendance", "/groups", "/worship", "/members", "/operations/overview", "/new-family", "/pastoral", "/sermons"],
  staff: ["/attendance", "/groups", "/members", "/worship", "/new-family", "/operations/overview", "/pastoral", "/sermons"],
  assistant: ["/attendance", "/worship", "/new-family", "/pastoral", "/sermons", "/operations/overview"],
  welcome: ["/new-family", "/attendance", "/worship", "/pastoral", "/sermons", "/operations/overview"],
  member: ["/new-family", "/attendance", "/worship", "/pastoral", "/sermons"],
} as const satisfies Record<Role, readonly WorkflowPath[]>;
const commonShortcuts = ["/prayer", "/community", "/links"] as const;

export type HomeShortcut = { destination: WorkflowPath; href: string; messageKey: MessageKey };

export function getHomeShortcuts(role: Role | null, items: readonly NavItem[],
  attendance: { canCheck: boolean; canManageExtraCounts: boolean } | null = null,
): { items: HomeShortcut[]; prioritized: boolean } {
  if (!role) return { items: [], prioritized: false };
  const visible = new Set(items.map(item => item.href));
  const work = workPriorities[role].filter(path => visible.has(path));
  // Preserve the community reading shortcuts for members without an operational role/grant.
  const paths = [...new Set<WorkflowPath>([...work, ...commonShortcuts])].filter(path => visible.has(path)).slice(0, 3);
  return {
    prioritized: work.length > 0,
    items: paths.map(destination => {
      if (destination === "/attendance" && attendance?.canCheck)
        return { destination, href: "/attendance#attendance-checklist", messageKey: "viewAttendance" };
      if (destination === "/attendance" && attendance?.canManageExtraCounts)
        return { destination, href: "/attendance?focus=extras", messageKey: "atExtra" };
      return { destination, href: destination, messageKey: workflowMessages[destination] };
    }),
  };
}

/** Keep the public quick links and their order stable; move existing work sections
 * and links forward without duplicating them or changing breadcrumb grouping. */
export function getRoleNavGroups(items: readonly NavItem[], role: Role | null = null) {
  const sections = groupNavItems(items);
  if (!role) return sections;
  const ranks = new Map<string, number>(workPriorities[role].map((path, index) => [path, index]));
  const rank = (item: NavItem) => ranks.get(item.href) ?? Number.MAX_SAFE_INTEGER;
  const sectionRank = (section: (typeof sections)[number]) =>
    section.id === "quick" ? -1 : Math.min(...section.items.map(rank));
  return sections.sort((a, b) => sectionRank(a) - sectionRank(b)).map(section => ({
    ...section,
    items: section.id === "quick" ? section.items : [...section.items].sort((a, b) => rank(a) - rank(b)),
  }));
}
