"use client";

import Link from "next/link";
import { LogIn } from "lucide-react";
import { LanguageToggle, useLanguage } from "@/components/language-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { SeasonalThemeControl } from "@/components/seasonal-theme";
import { SignOutButton } from "@/components/sign-out-button";

export function NavigationTools({ signedIn, authEnabled }: { signedIn: boolean; authEnabled: boolean }) {
  const { t, locale } = useLanguage();
  return <div className="navigation-tools" role="group" aria-label={t("account")} lang={locale}>
    <LanguageToggle compact />
    <ThemeToggle compact />
    <SeasonalThemeControl compact />
    <span className="nav-tool-divider" aria-hidden="true" />
    {signedIn ? <SignOutButton enabled={authEnabled} compact /> :
      <Link className="nav-tool nav-tool-account" href="/" aria-label={t("signIn")} title={t("signIn")} data-tooltip={t("signIn")}>
        <LogIn size={18} aria-hidden="true" />
      </Link>}
  </div>;
}
