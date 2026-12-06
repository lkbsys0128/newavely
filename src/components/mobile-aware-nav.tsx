"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { NavItem } from "@/lib/navigation";
import { getSectionEmoji } from "@/lib/ui-emojis";
import { useLanguage } from "@/components/language-provider";
import { navMessageKeys } from "@/lib/i18n";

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
      {items.map((item) => (
        <Link
          aria-current={pathname === item.href ? "page" : undefined}
          href={item.href}
          key={item.href}
          onClick={closeMobileMenu}
        >
          <span className="ui-emoji nav-emoji" aria-hidden="true">
            {getSectionEmoji(item.label)}
          </span>
          <span>{navMessageKeys[item.href] ? t(navMessageKeys[item.href]) : item.label}</span>
        </Link>
      ))}
    </nav>
  );
}
