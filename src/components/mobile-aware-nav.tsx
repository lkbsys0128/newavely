"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BookOpenText, CalendarDays, CircleUserRound, ClipboardCheck, HandHeart, ListChecks,
  LayoutDashboard, Link2, MessageSquareText, Network, Newspaper, ScrollText,
  ChevronRight, ShieldCheck, UserRoundPlus, UsersRound, type LucideIcon,
} from "lucide-react";
import type { NavItem } from "@/lib/navigation";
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
  "/feedback": MessageSquareText,
  "/permissions": ShieldCheck,
  "/audit": ScrollText,
};

export function MobileAwareNav({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const { t, locale } = useLanguage();

  function closeMobileMenu() {
    const control = document.getElementById("mobile-menu-control");
    if (control instanceof HTMLInputElement) {
      control.checked = false;
      control.dispatchEvent(new Event("change"));
    }
  }

  return (
    <nav className="nav-list" id="primary-navigation" lang={locale} aria-label={t("sections")}>
      <p className="nav-menu-title">{t("menu")}</p>
      {items.map(({ href, label }) => {
        const Icon = navIcons[href] ?? Link2;
        return (
          <Link
            aria-current={pathname === href ? "page" : undefined}
            href={href}
            key={href}
            onClick={closeMobileMenu}
          >
            <Icon className="nav-icon" size={22} aria-hidden="true" />
            <span>{navMessageKeys[href] ? t(navMessageKeys[href]) : label}</span>
            <ChevronRight className="nav-menu-chevron" size={17} aria-hidden />
          </Link>
        );
      })}
    </nav>
  );
}
