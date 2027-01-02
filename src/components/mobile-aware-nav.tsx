"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, type ReactNode } from "react";
import {
  BookOpenText, CalendarDays, ChevronDown, ChevronRight, CircleHelp, CircleUserRound, ClipboardCheck, ClipboardList, HandHeart, ListChecks,
  House, LayoutDashboard, Link2, Mail, MessageSquareText, Mic, Music2, Network, Newspaper, Presentation, ScrollText,
  ShieldCheck, UserRoundPlus, UsersRound, type LucideIcon,
} from "lucide-react";
import { getActiveNavHref, getRoleNavGroups, groupNavItems, visibleWorshipTeams, type NavItem } from "@/lib/navigation";
import { useLanguage } from "@/components/language-provider";
import type { Role } from "@/lib/rbac";
import { navItemMessageKey, navMessageKeys } from "@/lib/navigation-labels";
import { labels } from "@/lib/weekly-worship";
import { cueHref, ministryTeamHref, tasksForWorshipView, worshipTaskView, worshipHref, worshipTeamHomeHref, worshipTeamForPath, worshipTeams, type WorshipTeam } from "@/lib/worship-workspaces";

const navIcons: Record<string, LucideIcon> = {
  "/": House,
  "/operations/overview": LayoutDashboard,
  "/space": CircleUserRound,
  "/community": UsersRound,
  "/profile": CircleUserRound,
  "/members": UsersRound,
  "/new-family": UserRoundPlus,
  "/groups": Network,
  "/attendance": ClipboardCheck,
  "/calendar": CalendarDays,
  "/prayer": HandHeart,
  "/prayer-request": Mail,
  "/bulletin": Newspaper,
  "/praise": Music2,
  "/sermons": BookOpenText,
  "/links": Link2,
  "/guide": CircleHelp,
  "/feedback": MessageSquareText,
  "/permissions": ShieldCheck,
  "/audit": ScrollText,
  "/pastoral": HandHeart,
};

const teamIcons: Record<WorshipTeam, LucideIcon> = {
  music: Music2, service: Presentation, welcome: HandHeart, groups: UsersRound, admin: ClipboardList,
};

type NavProps = { items: readonly NavItem[]; onNavigate: () => void; role?: Role | null };

export function MobileAwareNav(props: NavProps) {
  return <Suspense fallback={<NavigationList {...props} />}>
    <DatedNavigationList {...props} />
  </Suspense>;
}

function DatedNavigationList(props: NavProps) {
  const searchParams = useSearchParams();
  return <NavigationList {...props} date={searchParams.get("date") ?? undefined} task={searchParams.get("task") ?? undefined} />;
}

function navigationTeam(pathname: string): WorshipTeam | undefined {
  return worshipTeamForPath(pathname) ??
    (pathname === "/worship/announcements" || pathname.startsWith("/worship/announcements/") ? "service"
      : pathname === "/worship/song-archive" ? "music" : undefined);
}

export function revealCurrentNav(nav: HTMLElement | null) {
  const current = nav?.querySelector<HTMLElement>('a[aria-current="page"]');
  if (!nav || !current || !current.getClientRects().length) return;
  const bounds = nav.getBoundingClientRect(), row = current.getBoundingClientRect();
  // Scroll the sidebar only, never the underlying reading/work area.
  if (row.top < bounds.top + 8) nav.scrollTop += row.top - bounds.top - 8;
  else if (row.bottom > bounds.bottom - 8) nav.scrollTop += row.bottom - bounds.bottom + 8;
}

export function NavigationLocation({ items }: { items: readonly NavItem[] }) {
  const pathname = usePathname();
  const params = useSearchParams();
  const { t, locale } = useLanguage();
  const activeHref = getActiveNavHref(pathname, items);
  if (pathname.startsWith("/worship/preview")) return null;
  const worshipItem = items.find(item => item.href === "/worship");
  const visibleTeams = visibleWorshipTeams(worshipItem);
  const team = visibleTeams.find(team => pathname === ministryTeamHref(team) || team === navigationTeam(pathname));
  const section = groupNavItems(items).find(section => section.items.some(item => item.href === activeHref ||
    (team && item.href === "/worship")));
  if (section?.id !== "operations" && section?.id !== "ministry") return null;
  const item = items.find(item => item.href === activeHref);
  const key = item && navItemMessageKey(item);
  const task = params.get("task");
  const parent = team
    ? (pathname === ministryTeamHref(team) ? t(worshipTeams[team].title) : t("wwTeamPrepLink").replace("{team}", t(worshipTeams[team].title)))
    : activeHref === "/worship" && (pathname !== "/worship" || task) ? t("wwWeeklyPrep")
    : key ? t(key) : item?.label ?? "";
  const detail = pathname.startsWith("/members/") ? t("uiMemberDetail")
    : pathname === "/groups/years" ? t("navGroupYears")
    : pathname === "/worship/cue" ? t("cueTitle")
    : pathname === "/worship/announcements/templates" && team === "service" ? t("adsTemplates")
    : pathname === "/worship/announcements" && team === "service" ? t("adsWorkspace")
    : pathname === "/worship/song-archive" && team === "music" ? t("navSongArchive")
    : pathname === "/worship" && task === "script" && worshipItem && (!worshipItem.worshipTeams || worshipItem.duties?.some(duty => duty.task === "script")) ? t("wwScriptText") : "";
  if (!parent) return null;
  return <div className="nav-current-location" lang={locale} aria-label={t("navCurrentLocation")} role="group">
    <span>{t(section.label)}</span><ChevronRight size={14} aria-hidden="true" />
    <span aria-current={detail ? undefined : "page"}>{parent}</span>
    {detail && <><ChevronRight size={14} aria-hidden="true" /><span aria-current="page">{detail}</span></>}
  </div>;
}

function MinistryDisclosure({ className, icon: Icon, label, active, children }: {
  className: string;
  icon: LucideIcon;
  label: string;
  active: boolean;
  children: ReactNode;
}) {
  return (
    <details className={`nav-ministry-disclosure ${className}`} open={active || undefined}>
      <summary data-current-section={active || undefined}>
        <Icon className="nav-icon" size={22} strokeWidth={1.75} aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown className="nav-ministry-chevron" size={16} aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}

function NavigationList({ items, onNavigate, date, task, role }: NavProps & { date?: string; task?: string }) {
  const pathname = usePathname();
  const { t, locale } = useLanguage();
  const activeHref = getActiveNavHref(pathname, items);
  const activeTeam = navigationTeam(pathname);
  const activeHost = pathname === "/worship" && task === "script";
  const worshipItem = items.find(item => item.href === "/worship");
  const fullBoard = Boolean(worshipItem && !worshipItem.worshipTeams);
  const duties = worshipItem?.duties ?? [];
  const hostDuties = duties.filter(duty => duty.task === "script");
  const visibleTeams = visibleWorshipTeams(worshipItem);
  const weeklyTeams = visibleTeams.filter(team => tasksForWorshipView(team).length > 0);
  const sharedCueOnly = !fullBoard && !weeklyTeams.length && worshipItem?.sharedWorship === true;
  const sharedOnly = sharedCueOnly && !worshipItem?.worshipOverview;
  const dutyOnly = !fullBoard && !weeklyTeams.length && !worshipItem?.worshipOverview && !sharedOnly;
  const showWeeklyPrep = !dutyOnly || duties.length > 0;
  // Music has separate destinations for weekly preparation and team activities.
  const spaceTeams = visibleTeams.filter(team => team === "music" || tasksForWorshipView(team).length === 0);
  const inMinistryTeam = !activeTeam && spaceTeams.some(team => pathname === ministryTeamHref(team));
  const worshipDay = activeHref === "/worship" || inMinistryTeam || activeHref === "/sermons" ? date : undefined;
  const overviewDay = sharedOnly ? undefined : dutyOnly && !duties.some(d => d.day === worshipDay) ? duties[0]?.day : worshipDay;
  const sections = getRoleNavGroups(items, role);
  const navigation = useRef<HTMLElement>(null);
  useEffect(() => revealCurrentNav(navigation.current), [pathname, date, task]);

  function renderHostLink(assignedDay?: string) {
    const current = activeHost && (!assignedDay || assignedDay === date);
    return (
      <Link key={assignedDay ?? "script"} href={worshipHref({ task: "script" }, assignedDay ?? worshipDay)}
        aria-current={current ? "page" : undefined} prefetch={false} onNavigate={onNavigate}>
        <Mic className="nav-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
        <span>{t("wwScriptText")}{assignedDay && ` · ${assignedDay.slice(5).replace("-", "/")}`}</span>
      </Link>
    );
  }

  function renderTeamLink(team: WorshipTeam, destination: "prep" | "page") {
    const Icon = teamIcons[team];
    const prep = destination === "prep";
    const teamTitle = t(worshipTeams[team].title);
    const title = prep ? t("wwTeamPrepLink").replace("{team}", teamTitle) : teamTitle;
    const href = prep ? worshipTeamHomeHref(team, worshipDay) : ministryTeamHref(team, worshipDay);
    const current = prep ? activeTeam === team : !activeTeam && pathname === ministryTeamHref(team);
    return (
      <Link key={team} href={href} aria-current={current ? "page" : undefined}
        prefetch={false} onNavigate={onNavigate}>
        <Icon className="nav-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
        <span>{title}</span>
      </Link>
    );
  }

  function renderItem(item: NavItem) {
    const { href, label } = item;
    const messageKey = navItemMessageKey(item);
    const Icon = navIcons[href] ?? Link2;
    return (
      <Link aria-current={activeHref === href ? "page" : undefined}
        href={href} prefetch={false} key={href} onNavigate={onNavigate}>
        <Icon className="nav-icon" size={22} strokeWidth={1.75} aria-hidden="true" />
        <span>{messageKey ? t(messageKey) : label}</span>
      </Link>
    );
  }

  return (
    <nav ref={navigation} className="nav-list" id="primary-navigation" lang={locale} aria-label={t("sections")} tabIndex={0}>
      {sections.map(section => section.id === "quick" ? (
        <div className="nav-quick-links" role="group" aria-label={t(section.label)} key={section.id}>
          {section.items.map(renderItem)}
        </div>
      ) : (
        <section className="nav-purpose" aria-labelledby={`nav-heading-${section.id}`} key={section.id}>
          <h2 id={`nav-heading-${section.id}`}>{t(section.label)}</h2>
          {section.id === "ministry" && (showWeeklyPrep || spaceTeams.length > 0) && (
            <div key={pathname}>
              {showWeeklyPrep && <MinistryDisclosure className="nav-worship-teams" icon={ListChecks}
                label={t("wwWeeklyPrep")} active={activeHref === "/worship" && !inMinistryTeam}>
                <div className="nav-worship-team-links">
                  <Link className="nav-worship-overview"
                    href={worshipHref({}, overviewDay)} aria-current={activeHref === "/worship" && !activeTeam && !task && pathname === "/worship" ? "page" : undefined}
                    prefetch={false} onNavigate={onNavigate}><span>{t(navMessageKeys["/worship"])}</span></Link>
                  {(weeklyTeams.length > 0 || sharedCueOnly) &&
                    <Link href={cueHref(sharedCueOnly ? undefined : worshipDay)} aria-current={pathname === "/worship/cue" ? "page" : undefined}
                      prefetch={false} onNavigate={onNavigate}><ClipboardList size={17} aria-hidden /><span>{t("cueTitle")}</span></Link>}
                  {fullBoard ? renderHostLink() : hostDuties.map(duty => renderHostLink(duty.day))}
                  {weeklyTeams.map(team => renderTeamLink(team, "prep"))}
                </div>
              </MinistryDisclosure>}
              {spaceTeams.length > 0 && <MinistryDisclosure className="nav-ministry-pages" icon={UsersRound}
                label={t("navTeamPages")} active={inMinistryTeam}>
                <div className="nav-ministry-teams">
                  {spaceTeams.map(team => renderTeamLink(team, "page"))}
                </div>
              </MinistryDisclosure>}
            </div>
          )}
          <div className="nav-purpose-items">
            {section.id === "ministry" && duties.filter(duty => duty.task !== "script").map(duty => {
              return <Link key={duty.task + duty.day} href={worshipHref(worshipTaskView(duty.task), duty.day)}
                aria-current={activeHref === "/worship" && task === duty.task && date === duty.day ? "page" : undefined}
                prefetch={false} onNavigate={onNavigate}>
                <ListChecks className="nav-icon" size={22} strokeWidth={1.75} aria-hidden="true" />
                <span>{t(labels[duty.task][0])} · {duty.day.slice(5).replace("-", "/")}</span>
              </Link>;
            })}
            {section.items.filter(item => item.href !== "/worship").map(renderItem)}
          </div>
        </section>
      ))}
    </nav>
  );
}
