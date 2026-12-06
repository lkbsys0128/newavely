"use client";

import Link from "next/link";
import { LogIn, Menu, X } from "lucide-react";
import { useEffect, useState } from "react";
import { LanguageToggle, useLanguage } from "@/components/language-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { PersonalSeasonalControl, SeasonalThemeControl } from "@/components/seasonal-theme";
import { SignOutButton } from "@/components/sign-out-button";

export function NavigationTools({ signedIn, authEnabled, canManageSeasonal = false }: { signedIn: boolean; authEnabled: boolean; canManageSeasonal?: boolean }) {
  const { t, locale } = useLanguage();
  return <div className="navigation-tools" role="group" aria-label={t("account")} lang={locale}>
    <LanguageToggle compact />
    <ThemeToggle compact />
    <PersonalSeasonalControl compact />
    {canManageSeasonal && <SeasonalThemeControl compact />}
    <span className="desktop-account-tool">
      {signedIn ? <SignOutButton enabled={authEnabled} compact /> :
        <Link className="nav-tool nav-tool-account" href="/" aria-label={t("signIn")} title={t("signIn")}><LogIn size={18} aria-hidden="true" /></Link>}
    </span>
  </div>;
}

export function MobileMenuButton({ signedIn, authEnabled }: { signedIn: boolean; authEnabled: boolean }) {
  const { t, locale } = useLanguage();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    const control = document.getElementById("mobile-menu-control");
    if (!(control instanceof HTMLInputElement)) return;
    const sync = () => setMenuOpen(control.checked);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || !control.checked) return;
      control.checked = false;
      sync();
      document.getElementById("header-menu-button")?.focus();
    };
    control.addEventListener("change", sync);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      control.removeEventListener("change", sync);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, []);

  function toggleMenu() {
    const control = document.getElementById("mobile-menu-control");
    if (!(control instanceof HTMLInputElement)) return;
    control.checked = !control.checked;
    control.dispatchEvent(new Event("change"));
  }
  return <div className="navigation-tools header-menu-tools" data-signed-in={signedIn} lang={locale}>
    <button className="nav-tool nav-tool-menu" id="header-menu-button" type="button"
      aria-label={t("menu")} title={t("menu")} aria-expanded={menuOpen}
      aria-controls="navigation-panel" onClick={toggleMenu}>
      {menuOpen ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
    </button>
    {signedIn ? <SignOutButton enabled={authEnabled} compact /> :
      <Link className="nav-tool nav-tool-account" href="/" aria-label={t("signIn")} title={t("signIn")} data-tooltip={t("signIn")}>
        <LogIn size={18} aria-hidden="true" />
      </Link>}
  </div>;
}
