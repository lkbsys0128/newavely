"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import {
  BookOpenText, CalendarDays, ChevronDown, CircleHelp, CircleUserRound, ClipboardCheck, ClipboardList, HandHeart, ListChecks,
  House, LayoutDashboard, Link2, MessageSquareText, Music2, Network, Newspaper, Presentation, ScrollText,
  ShieldCheck, UserRoundPlus, UsersRound, type LucideIcon,
} from "lucide-react";
import { getActiveNavHref, groupNavItems, visibleWorshipTeams, type NavItem } from "@/lib/navigation";
import { useLanguage } from "@/components/language-provider";
import { navMessageKeys } from "@/lib/i18n";
import { ministryTeamHref, worshipHref, worshipTeamForPath, worshipTeams, type WorshipTeam } from "@/lib/worship-workspaces";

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
  "/bulletin": Newspaper,
  "/sermons": BookOpenText,
  "/links": Link2,
  "/guide": CircleHelp,
  "/feedback": MessageSquareText,
  "/permissions": ShieldCheck,
  "/audit": ScrollText,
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
  return <NavigationList {...props} date={searchParams.get("date") ?? undefined} />;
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

function NavigationList({ items, onNavigate, date }: NavProps & { date?: string }) {
  const pathname = usePathname();
  const { t, locale } = useLanguage();
  const activeHref = getActiveNavHref(pathname, items);
  const activeTeam = worshipTeamForPath(pathname);
  const worshipDay = activeHref === "/worship" ? date : undefined;
  const homeItem = items.find(item => item.href === "/");
  const worshipItem = items.find(item => item.href === "/worship");
  const visibleTeams = visibleWorshipTeams(worshipItem);
  const inMinistryTeam = visibleTeams.some(team => pathname === ministryTeamHref(team));
  const sections = groupNavItems(items.filter(item => item.href !== "/"));

  function renderItem({ href, label, messageKey = navMessageKeys[href] }: NavItem) {
    const Icon = navIcons[href] ?? Link2;
    return (
      <Link aria-current={activeHref === href ? "page" : undefined}
        className={href === "/" ? "nav-home" : undefined} href={href} prefetch={false} key={href} onNavigate={onNavigate}>
        <Icon className="nav-icon" size={22} strokeWidth={1.75} aria-hidden="true" />
        <span>{messageKey ? t(messageKey) : label}</span>
      </Link>
    );
  }

  return (
    <nav className="nav-list" id="primary-navigation" lang={locale} aria-label={t("sections")} tabIndex={0}>
      {homeItem && renderItem(homeItem)}
      {sections.map(section => (
        <section className="nav-purpose" aria-labelledby={`nav-heading-${section.id}`} key={section.id}>
          <h2 id={`nav-heading-${section.id}`}>{t(section.label)}</h2>
          {section.id === "ministry" && visibleTeams.length > 0 && (
            <div key={pathname}>
              <MinistryDisclosure className="nav-worship-teams" icon={ListChecks}
                label={t("wwWeeklyPrep")} active={activeHref === "/worship"}>
                <div className="nav-worship-team-links">
                  {worshipItem && !worshipItem.worshipTeams && <Link className="nav-worship-overview"
                    href={worshipHref({}, worshipDay)} aria-current={activeHref === "/worship" && !activeTeam ? "page" : undefined}
                    prefetch={false} onNavigate={onNavigate}><span>{t("wwOverview")}</span></Link>}
                  {visibleTeams.map(team => <Link key={team} href={worshipHref({ team }, worshipDay)}
                    aria-current={activeTeam === team ? "page" : undefined} prefetch={false} onNavigate={onNavigate}>
                    <span>{t("wwTeamPrepLink").replace("{team}", t(worshipTeams[team].title))}</span>
                  </Link>)}
                </div>
              </MinistryDisclosure>
              <MinistryDisclosure className="nav-ministry-pages" icon={UsersRound}
                label={t("navTeamPages")} active={inMinistryTeam}>
                <div className="nav-ministry-teams">
                  {visibleTeams.map(team => {
                    const href = ministryTeamHref(team);
                    const Icon = teamIcons[team];
                    return <Link key={team} href={href} aria-current={pathname === href ? "page" : undefined}
                      prefetch={false} onNavigate={onNavigate}>
                      <Icon className="nav-icon" size={18} strokeWidth={1.75} aria-hidden="true" />
                      <span>{t(worshipTeams[team].title)}</span>
                    </Link>;
                  })}
                </div>
              </MinistryDisclosure>
            </div>
          )}
          <div className={section.id === "worship" ? "nav-purpose-items nav-worship-shortcuts" : "nav-purpose-items"}>
            {section.items.filter(item => item.href !== "/worship").map(renderItem)}
          </div>
        </section>
      ))}
    </nav>
  );
}
