"use client";

import Link from "next/link";
import { ChevronDown, CircleHelp, LogIn, Menu, Settings2, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { BrandLink, LanguageToggle, NavigationRegion, useLanguage } from "@/components/language-provider";
import { MobileAwareNav } from "@/components/mobile-aware-nav";
import { ThemeToggle, useThemeSetting } from "@/components/theme-toggle";
import { PersonalSeasonalControl, SeasonalThemeControl } from "@/components/seasonal-theme";
import { SignOutButton } from "@/components/sign-out-button";
import { NotificationCenter } from "@/components/notification-center";
import { createClient } from "@/lib/supabase/browser";
import type { NavItem } from "@/lib/navigation";
import { textSizeCookie, type TextSize } from "@/lib/text-size";

const mobileMenuQuery = "(max-width: 760px), (max-width: 950px) and (max-height: 480px) and (orientation: landscape)";

const textSizeLabels = { small: "textSizeSmall", default: "textSizeDefault", large: "textSizeLarge" } as const;
const textSizeOptions = ["small", "default", "large"] as const;

function applyTextSize(size: TextSize) {
  document.documentElement.dataset.textSize = size;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${textSizeCookie}=${size}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

function NavigationTools({ initialTextSize, canManageSeasonal, mobile, expanded, onToggle }: {
  initialTextSize: TextSize;
  canManageSeasonal: boolean;
  mobile: boolean;
  expanded: boolean;
  onToggle: () => void;
}) {
  const { t, locale } = useLanguage();
  const [textSize, setTextSize] = useState(initialTextSize);
  const { theme, toggleTheme } = useThemeSetting();

  function changeTextSize(size: TextSize) {
    setTextSize(size);
    applyTextSize(size);
  }

  return (
    <section className="nav-preferences" aria-labelledby="nav-preferences-title" lang={locale}>
      {mobile ? (
        <button className="nav-preferences-toggle" type="button" onClick={onToggle} aria-expanded={expanded}
          aria-controls="nav-preferences-controls" aria-labelledby="nav-preferences-title" aria-describedby="nav-preferences-summary">
          <Settings2 size={18} aria-hidden="true" />
          <span id="nav-preferences-title">{t("navPreferences")}</span>
          <span id="nav-preferences-summary" className="nav-preferences-summary">
            {locale === "ko" ? "KOR" : "ENG"} · {t(theme === "dark" ? "navThemeDark" : "navThemeLight")} · {t(textSizeLabels[textSize])}
          </span>
          <ChevronDown className="nav-preferences-chevron" size={17} aria-hidden="true" />
        </button>
      ) : (
        <div className="nav-preferences-heading"><h2 id="nav-preferences-title">{t("navPreferences")}</h2></div>
      )}
      <div className="nav-preferences-controls" id="nav-preferences-controls" hidden={mobile && !expanded}>
        <div className="navigation-tools nav-preferences-appearance">
          <div className="nav-preference" role="group" aria-labelledby="nav-language-label">
            <span className="nav-preference-label" id="nav-language-label">{t("navLanguage")}</span>
            <div className="nav-preference-track"><LanguageToggle compact /></div>
          </div>
          <div className="nav-preference" role="group" aria-labelledby="nav-theme-label">
            <span className="nav-preference-label" id="nav-theme-label">{t("navTheme")}</span>
            <div className="nav-preference-track">
              <ThemeToggle compact theme={theme} onToggle={toggleTheme} />
              <PersonalSeasonalControl compact />
              {canManageSeasonal && <SeasonalThemeControl compact />}
            </div>
          </div>
        </div>
        <div className="nav-preference nav-text-size" role="group" aria-labelledby="nav-text-size-label">
          <span id="nav-text-size-label">{t("textSize")}</span>
          <div className="nav-text-size-options">
            {textSizeOptions.map(size => (
              <button key={size} type="button" data-size={size} aria-label={t(textSizeLabels[size])} aria-pressed={textSize === size} onClick={() => changeTextSize(size)}>
                <span className="nav-size-text">{t(textSizeLabels[size])}</span>
                <span className="nav-size-sample" aria-hidden="true">{locale === "ko" ? "가" : "A"}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
}

function NavigationAccount({ signedIn, authEnabled, onNavigate }: {
  signedIn: boolean;
  authEnabled: boolean;
  onNavigate: () => void;
}) {
  const { t, locale } = useLanguage();
  const pathname = usePathname();
  return <div className="navigation-tools header-account-tool" lang={locale}>
    <Link className="nav-tool nav-tool-guide" href="/guide" prefetch={false} onNavigate={onNavigate}
      aria-label={t("firstVisitGuide")} data-tooltip={t("firstVisitGuide")}
      aria-current={pathname === "/guide" ? "page" : undefined}>
      <CircleHelp size={20} aria-hidden="true" />
    </Link>
    {signedIn ? <SignOutButton enabled={authEnabled} compact /> :
      <Link className="nav-tool nav-tool-account" href="/#sign-in" prefetch={false} onNavigate={onNavigate} aria-label={t("signIn")} title={t("signIn")} data-tooltip={t("signIn")}>
        <LogIn size={18} aria-hidden="true" />
      </Link>}
  </div>;
}

function NavigationBrand({ onNavigate }: { onNavigate: () => void }) {
  return <BrandLink onNavigate={onNavigate}><span className="newave-logo" aria-hidden="true" /></BrandLink>;
}

export function NavigationMenu({ items, signedIn, authEnabled, initialTextSize, canManageSeasonal, inboxMember }: {
  inboxMember?: string;
  items: readonly NavItem[];
  signedIn: boolean;
  authEnabled: boolean;
  initialTextSize: TextSize;
  canManageSeasonal: boolean;
}) {
  const { t, locale } = useLanguage();
  const pathname = usePathname();
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const openedPath = useRef("");
  const [mode, setMode] = useState<"closed" | "desktop" | "mobile">("closed");
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [checkingAccess, refreshAccess] = useTransition();
  const accountSignedIn = signedIn && !sessionEnded;
  const visibleItems = sessionEnded || checkingAccess ? items.filter(item => item.public) : items;

  function closeMenu() {
    dialog.current?.close();
  }

  function toggleMenu() {
    const panel = dialog.current;
    if (!panel) return;
    if (panel.open) {
      panel.close();
      return;
    }
    openedPath.current = pathname;
    setPreferencesOpen(false);
    if (window.matchMedia(mobileMenuQuery).matches) {
      panel.showModal();
      setMode("mobile");
      closeButton.current?.focus({ preventScroll: true });
    } else {
      panel.show();
      setMode("desktop");
    }
    panel.querySelector("nav")?.scrollTo({ top: 0 });
    panel.scrollTop = 0;
  }

  useEffect(() => {
    const media = window.matchMedia(mobileMenuQuery);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dialog.current?.open && !dialog.current.matches(":modal")) closeMenu();
    };
    const closeOutside = (event: PointerEvent) => {
      if (dialog.current?.open && !dialog.current.matches(":modal") && event.target instanceof Element && !event.target.closest(".sidebar")) closeMenu();
    };
    media.addEventListener("change", closeMenu);
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      media.removeEventListener("change", closeMenu);
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOutside);
    };
  }, []);

  useEffect(() => {
    if (openedPath.current !== pathname) closeMenu();
  }, [pathname]);

  useEffect(() => {
    if (!signedIn || !authEnabled) return;
    let wasAway = false;
    const markAway = () => { wasAway = true; };
    const refreshOnReturn = () => {
      if (!wasAway || document.visibilityState !== "visible") return;
      wasAway = false;
      if (dialog.current?.open) refreshAccess(() => router.refresh());
    };
    const visibilityChanged = () => {
      if (document.visibilityState === "hidden") markAway();
      else refreshOnReturn();
    };
    window.addEventListener("blur", markAway);
    window.addEventListener("focus", refreshOnReturn);
    document.addEventListener("visibilitychange", visibilityChanged);
    const { data: { subscription } } = createClient().auth.onAuthStateChange(event => {
      if (event !== "SIGNED_OUT") return;
      setSessionEnded(true);
      closeMenu();
      router.refresh();
    });
    return () => {
      window.removeEventListener("blur", markAway);
      window.removeEventListener("focus", refreshOnReturn);
      document.removeEventListener("visibilitychange", visibilityChanged);
      subscription.unsubscribe();
    };
  }, [signedIn, authEnabled, router]);

  const account = <NavigationAccount signedIn={accountSignedIn} authEnabled={authEnabled} onNavigate={closeMenu} />;
  const navigation = <MobileAwareNav key="nav" items={visibleItems} mobile={mode === "mobile"} onNavigate={closeMenu} />;
  const preferences = <NavigationTools key="preferences" initialTextSize={initialTextSize}
    canManageSeasonal={canManageSeasonal && accountSignedIn && !checkingAccess}
    mobile={mode === "mobile"} expanded={preferencesOpen} onToggle={() => setPreferencesOpen(value => !value)} />;
  return (
    <NavigationRegion as="aside" className="sidebar" label="mainMenu">
      <div className="brand-header">
        <div className="navigation-tools header-menu-tools">
          <button className="nav-tool nav-tool-menu" id="header-menu-button" type="button"
            aria-label={t("menu")} title={t("menu")} aria-expanded={mode !== "closed"}
            aria-controls="navigation-panel" aria-haspopup="dialog" onClick={toggleMenu}>
            {mode === "desktop" ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
          </button>
        </div>
        <NavigationBrand onNavigate={closeMenu} />
        <div className="navigation-tools header-account-tool header-actions">
          {accountSignedIn && inboxMember && <NotificationCenter key={inboxMember} closeMenu={closeMenu} />}
          {mode !== "mobile" && account}
        </div>
      </div>
      <dialog ref={dialog} className="sidebar-menu" id="navigation-panel" aria-label={t("mainMenu")} onClose={() => setMode("closed")}>
        <header className="nav-overlay-header">
          <NavigationBrand onNavigate={closeMenu} />
          {mode === "mobile" && <span className="nav-overlay-title" lang={locale}>{t("menu")}</span>}
          {mode === "mobile" && account}
          <div className="navigation-tools header-menu-tools">
            <button ref={closeButton} className="nav-tool" type="button" aria-label={t("navClose")} onClick={closeMenu}>
              <X size={22} strokeWidth={1.75} aria-hidden="true" />
            </button>
          </div>
        </header>
        {mode === "mobile" ? [navigation, preferences] : [preferences, navigation]}
      </dialog>
    </NavigationRegion>
  );
}
