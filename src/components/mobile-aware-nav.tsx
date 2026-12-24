"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpenText, CalendarDays, CircleHelp, CircleUserRound, ClipboardCheck, HandHeart, ListChecks,
  LayoutDashboard, Link2, MessageSquareText, Network, Newspaper, ScrollText,
  ShieldCheck, UserRoundPlus, UsersRound, type LucideIcon,
} from "lucide-react";
import { getActiveNavHref, groupNavItems, type NavItem } from "@/lib/navigation";
import { useLanguage } from "@/components/language-provider";
import { navMessageKeys } from "@/lib/i18n";

const navIcons: Record<string, LucideIcon> = {
  "/": LayoutDashboard,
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

export function MobileAwareNav({ items, mobile, onNavigate }: {
  items: readonly NavItem[];
  mobile: boolean;
  onNavigate: () => void;
}) {
  const pathname = usePathname();
  const { t, locale } = useLanguage();
  const activeHref = getActiveNavHref(pathname, items);

  function renderItem({ href, label }: NavItem) {
    const Icon = navIcons[href] ?? Link2;
    return (
      <Link aria-current={activeHref === href ? "page" : undefined} href={href} prefetch={false} key={href} onNavigate={onNavigate}>
        <Icon className="nav-icon" size={22} strokeWidth={mobile ? 1.75 : undefined} aria-hidden="true" />
        <span>{navMessageKeys[href] ? t(navMessageKeys[href]) : label}</span>
      </Link>
    );
  }

  return (
    <nav className="nav-list" id="primary-navigation" lang={locale} aria-label={t("sections")} tabIndex={mobile ? 0 : undefined}>
      {mobile ? groupNavItems(items).map(section => (
        <section className="nav-purpose" aria-labelledby={`nav-heading-${section.id}`} key={section.id}>
          <h2 id={`nav-heading-${section.id}`}>{t(section.label)}</h2>
          <div className={section.id === "worship" ? "nav-purpose-items nav-worship-shortcuts" : "nav-purpose-items"}>
            {section.items.map(renderItem)}
          </div>
        </section>
      )) : items.map(renderItem)}
    </nav>
  );
}
