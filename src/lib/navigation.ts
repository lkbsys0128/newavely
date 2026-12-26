import type { IndividualKey } from "./permission-center";
import type { MessageKey } from "./i18n";
import type { WorshipTeam } from "./worship-workspaces";
import { hasPermission, type Permission, type Role } from "./rbac";

const navSections = [
  ["worship", "navWorship"],
  ["community", "navCommunity"],
  ["personal", "navPersonal"],
  ["operations", "navOperations"],
  ["resources", "navResources"],
] as const satisfies readonly (readonly [string, MessageKey])[];

export type NavItem = {
  href: string;
  label: string;
  section: (typeof navSections)[number][0];
  requiredPermission?: Permission;
  hiddenForRoles?: Role[];
  public?: boolean;
  feature?: "memberExperience";
  worshipTeams?: readonly WorshipTeam[];
};

const registry: NavItem[] = [
  { href: "/", label: "홈", section: "community" },
  { href: "/operations/overview", label: "운영 현황", section: "operations", hiddenForRoles: ["member"] },
  { href: "/profile", label: "내 프로필", section: "personal" },
  { href: "/members", label: "멤버", section: "operations", requiredPermission: "members:read", hiddenForRoles: ["assistant", "welcome", "member"] },
  { href: "/new-family", label: "새가족", section: "operations", requiredPermission: "new-family:read" },
  { href: "/groups", label: "순", section: "community", requiredPermission: "groups:read", hiddenForRoles: ["assistant", "welcome", "member"] },
  { href: "/attendance", label: "출석", section: "community", requiredPermission: "attendance:read" },
  { href: "/calendar", label: "캘린더", section: "community" },
  { href: "/prayer", label: "오늘의 기도회", section: "worship", public: true },
  { href: "/bulletin", label: "주보", section: "worship", public: true },
  { href: "/worship", label: "이번 주 예배", section: "worship", requiredPermission: "roles:manage" },
  { href: "/sermons", label: "설교 자료", section: "resources", requiredPermission: "roles:manage" },
  { href: "/links", label: "링크", section: "resources", requiredPermission: "links:read", public: true },
  { href: "/guide", label: "처음 이용 안내", section: "resources", public: true },
  { href: "/feedback", label: "피드백", section: "operations" },
  { href: "/permissions", label: "권한", section: "operations" },
  { href: "/audit", label: "감사 로그", section: "operations", requiredPermission: "roles:manage" },
  { href: "/community", label: "공동체", section: "community", public: true, feature: "memberExperience" },
  { href: "/space", label: "나의 공간", section: "personal", public: true, feature: "memberExperience" },
];

export const navItems = registry.filter(item => !item.feature);

export function getVisibleNavItems(role: Role | null, access: readonly IndividualKey[] = [], memberExperience = false) {
  const availableItems = memberExperience ? registry : navItems;
  if (!role) return availableItems.filter((item) => item.public);

  return availableItems.filter((item) => {
    if (item.hiddenForRoles?.includes(role)) return false;
    if (item.href === "/worship" && (role === "leader" || access.some(key =>
      ["ministryLead","sermons","bulletin","publish","sheetSync"].includes(key)))) return true;
    if (item.href === "/sermons" && access.includes("sermons")) return true;
    if (item.href === "/attendance" && (access.includes("attendanceCheck") || access.includes("attendanceManage"))) return true;
    if (item.href === "/new-family" && access.includes("newFamily")) return true;
    if (!item.requiredPermission) return true;
    return hasPermission(role, item.requiredPermission);
  });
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
