"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import {
  BookOpenText, CalendarDays, ChevronDown, CircleHelp, CircleUserRound, ClipboardCheck, ClipboardList, HandHeart, ListChecks,
  House, LayoutDashboard, Link2, Mail, MessageSquareText, Mic, Music2, Network, Newspaper, Presentation, ScrollText,
  ShieldCheck, UserRoundPlus, UsersRound, type LucideIcon,
} from "lucide-react";
import { getActiveNavHref, groupNavItems, visibleWorshipTeams, type NavItem } from "@/lib/navigation";
import { useLanguage } from "@/components/language-provider";
import { navMessageKeys } from "@/lib/i18n";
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

type NavProps = { items: readonly NavItem[]; onNavigate: () => void };

export function MobileAwareNav(props: NavProps) {
  return <Suspense fallback={<NavigationList {...props} />}>
    <DatedNavigationList {...props} />
  </Suspense>;
}

function DatedNavigationList(props: NavProps) {
  const searchParams = useSearchParams();
  return <NavigationList {...props} date={searchParams.get("date") ?? undefined} task={searchParams.get("task") ?? undefined} />;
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
      <summary>
        <Icon className="nav-icon" size={22} strokeWidth={1.75} aria-hidden="true" />
        <span>{label}</span>
        <ChevronDown className="nav-ministry-chevron" size={16} aria-hidden="true" />
      </summary>
      {children}
    </details>
  );
}

function NavigationList({ items, onNavigate, date, task }: NavProps & { date?: string; task?: string }) {
  const pathname = usePathname();
  const { t, locale } = useLanguage();
  const activeHref = getActiveNavHref(pathname, items);
  const activeTeam = worshipTeamForPath(pathname);
  const activeHost = pathname === "/worship" && task === "script";
  const worshipItem = items.find(item => item.href === "/worship");
  const canViewWorshipOverview = Boolean(worshipItem && !worshipItem.worshipTeams);
  const visibleTeams = visibleWorshipTeams(worshipItem);
  const weeklyTeams = visibleTeams.filter(team => tasksForWorshipView(team).length > 0);
  // Music has separate weekly preparation and team-space destinations.
  const spaceTeams = visibleTeams.filter(team => team === "music" || tasksForWorshipView(team).length === 0);
  const inMinistryTeam = spaceTeams.some(team => pathname === ministryTeamHref(team));
  const worshipDay = activeHref === "/worship" || inMinistryTeam || activeHref === "/sermons" ? date : undefined;
  const sections = groupNavItems(items);

  function renderTeamLink(team: WorshipTeam, destination: "prep" | "page") {
    const Icon = teamIcons[team];
    const title = t(worshipTeams[team].title);
    const prep = destination === "prep";
    const href = prep ? worshipTeamHomeHref(team, worshipDay) : ministryTeamHref(team, worshipDay);
    const current = prep ? activeTeam === team : pathname === ministryTeamHref(team);
    return (
      <Link key={team} href={href} aria-current={current ? "page" : undefined}
        aria-label={prep ? t("wwTeamPrepLink").replace("{team}", title) : undefined}
        prefetch={false} onNavigate={onNavigate}>
        <Icon className="nav-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
        <span>{title}</span>
      </Link>
    );
  }

  function renderItem({ href, label, messageKey = navMessageKeys[href] }: NavItem) {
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
    <nav className="nav-list" id="primary-navigation" lang={locale} aria-label={t("sections")} tabIndex={0}>
      {sections.map(section => section.id === "quick" ? (
        <div className="nav-quick-links" role="group" aria-label={t(section.label)} key={section.id}>
          {section.items.map(renderItem)}
        </div>
      ) : (
        <section className="nav-purpose" aria-labelledby={`nav-heading-${section.id}`} key={section.id}>
          <h2 id={`nav-heading-${section.id}`}>{t(section.label)}</h2>
          {section.id === "ministry" && visibleTeams.length > 0 && (
            <div key={pathname}>
              {(canViewWorshipOverview || weeklyTeams.length > 0) && <MinistryDisclosure className="nav-worship-teams" icon={ListChecks}
                label={t("wwWeeklyPrep")} active={activeHref === "/worship" && !activeHost}>
                <div className="nav-worship-team-links">
                  {canViewWorshipOverview && <Link className="nav-worship-overview"
                    href={worshipHref({}, worshipDay)} aria-current={activeHref === "/worship" && !activeTeam && !activeHost && pathname !== "/worship/cue" ? "page" : undefined}
                    prefetch={false} onNavigate={onNavigate}><span>{t("wwOverview")}</span></Link>}
                  {weeklyTeams.length > 0 &&
                    <Link href={cueHref(worshipDay)} aria-current={pathname === "/worship/cue" ? "page" : undefined}
                      prefetch={false} onNavigate={onNavigate}><ClipboardList size={17} aria-hidden /><span>{t("cueTitle")}</span></Link>}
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
            {section.id === "ministry" && worshipItem?.duties?.map(duty => {
              const Icon = duty.task === "script" ? Mic : ListChecks;
              return <Link key={duty.task + duty.day} href={worshipHref(worshipTaskView(duty.task), duty.day)}
                aria-current={activeHref === "/worship" && task === duty.task && date === duty.day ? "page" : undefined}
                prefetch={false} onNavigate={onNavigate}>
                <Icon className="nav-icon" size={22} strokeWidth={1.75} aria-hidden="true" />
                <span>{t(duty.task === "script" ? "wwScriptText" : labels[duty.task][0])} · {duty.day.slice(5).replace("-", "/")}</span>
              </Link>;
            })}
            {section.id === "ministry" && canViewWorshipOverview && (
              <Link href={worshipHref({ task: "script" }, worshipDay)} aria-current={activeHost ? "page" : undefined}
                prefetch={false} onNavigate={onNavigate}>
                <Mic className="nav-icon" size={22} strokeWidth={1.75} aria-hidden="true" />
                <span>{t("wwScriptText")}</span>
              </Link>
            )}
            {section.items.filter(item => item.href !== "/worship").map(renderItem)}
          </div>
        </section>
      ))}
    </nav>
  );
}
