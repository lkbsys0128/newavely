import type { IndividualKey } from "./permission-center";
import { hasPermission, type Permission, type Role } from "./rbac";

export type NavItem = {
  href: string;
  label: string;
  requiredPermission?: Permission;
  hiddenForRoles?: Role[];
  public?: boolean;
};

export const navItems: NavItem[] = [
  { href: "/", label: "대시보드" },
  { href: "/profile", label: "내 프로필" },
  { href: "/members", label: "멤버", requiredPermission: "members:read", hiddenForRoles: ["assistant", "welcome", "member"] },
  { href: "/new-family", label: "새가족", requiredPermission: "new-family:read" },
  { href: "/groups", label: "순", requiredPermission: "groups:read", hiddenForRoles: ["assistant", "welcome", "member"] },
  { href: "/attendance", label: "출석", requiredPermission: "attendance:read" },
  { href: "/calendar", label: "캘린더" },
  { href: "/prayer", label: "오늘의 기도회", public: true },
  { href: "/bulletin", label: "주보", public: true },
  { href: "/worship", label: "이번 주 예배", requiredPermission: "roles:manage" },
  { href: "/sermons", label: "설교 자료", requiredPermission: "roles:manage" },
  { href: "/links", label: "링크", requiredPermission: "links:read", public: true },
  { href: "/feedback", label: "피드백" },
  { href: "/permissions", label: "권한" },
  { href: "/audit", label: "감사 로그", requiredPermission: "roles:manage" },
];

export function getVisibleNavItems(role: Role | null, access: readonly IndividualKey[] = []) {
  if (!role) return navItems.filter((item) => item.public);

  return navItems.filter((item) => {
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
