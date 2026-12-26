"use client";

import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Suspense } from "react";
import {
  BookOpenText, CalendarDays, ChevronDown, CircleHelp, CircleUserRound, ClipboardCheck, HandHeart, ListChecks,
  House, LayoutDashboard, Link2, MessageSquareText, Network, Newspaper, ScrollText,
  ShieldCheck, UserRoundPlus, UsersRound, type LucideIcon,
} from "lucide-react";
import { getActiveNavHref, groupNavItems, type NavItem } from "@/lib/navigation";
import { useLanguage } from "@/components/language-provider";
import { navMessageKeys } from "@/lib/i18n";
import { worshipHref, worshipTeamForPath, worshipTeamIds, worshipTeams } from "@/lib/worship-workspaces";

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
  "/worship": ListChecks,
  "/links": Link2,
  "/guide": CircleHelp,
  "/feedback": MessageSquareText,
  "/permissions": ShieldCheck,
  "/audit": ScrollText,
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

function NavigationList({ items, onNavigate, date }: NavProps & { date?: string }) {
  const pathname = usePathname();
  const { t, locale } = useLanguage();
  const activeHref = getActiveNavHref(pathname, items);
  const activeTeam = worshipTeamForPath(pathname);
  const inTeam = activeTeam !== undefined;
  const worshipDay = activeHref === "/worship" ? date : undefined;
  const worshipItem = items.find(item => item.href === "/worship");
  const visibleTeams = worshipItem?.worshipTeams ?? worshipTeamIds;

  function renderItem({ href, label, worshipTeams: scopedTeams }: NavItem) {
    const Icon = navIcons[href] ?? Link2;
    const destination = href === "/worship" ? worshipHref({ team: scopedTeams?.[0] }, worshipDay) : href;
    return (
      <Link aria-current={activeHref === href && !(href === "/worship" && inTeam) ? "page" : undefined}
        href={destination} prefetch={false} key={href} onNavigate={onNavigate}>
        <Icon className="nav-icon" size={22} strokeWidth={1.75} aria-hidden="true" />
        <span>{navMessageKeys[href] ? t(navMessageKeys[href]) : label}</span>
      </Link>
    );
  }

  return (
    <nav className="nav-list" id="primary-navigation" lang={locale} aria-label={t("sections")} tabIndex={0}>
      {groupNavItems(items).map(section => (
        <section className="nav-purpose" aria-labelledby={`nav-heading-${section.id}`} key={section.id}>
          <h2 id={`nav-heading-${section.id}`}>{t(section.label)}</h2>
          <div className={section.id === "worship" ? "nav-purpose-items nav-worship-shortcuts" : "nav-purpose-items"}>
            {section.items.map(renderItem)}
          </div>
          {section.id === "worship" && section.items.some(item => item.href === "/worship") && (
            <details className="nav-worship-teams" key={pathname} open={inTeam || undefined}>
              <summary><span>{t("wwTeamPages")}</span><ChevronDown size={16} aria-hidden="true" /></summary>
              {visibleTeams.map(team => <Link key={team} href={worshipHref({ team }, worshipDay)}
                aria-current={inTeam && activeTeam === team ? "page" : undefined} prefetch={false} onNavigate={onNavigate}>
                {t(worshipTeams[team].title)}
              </Link>)}
            </details>
          )}
        </section>
      ))}
    </nav>
  );
}
