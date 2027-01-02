"use client";

import Link from "next/link";
import { Bell, ChevronDown, ChevronRight, LogIn, Menu, PanelLeft, PanelLeftClose, Settings2, X } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { Suspense, useEffect, useRef, useState, useTransition } from "react";
import { BrandLink, LanguageToggle, NavigationRegion, useLanguage } from "@/components/language-provider";
import { MobileAwareNav, NavigationLocation, revealCurrentNav } from "@/components/mobile-aware-nav";
import { ThemeToggle, useThemeSetting } from "@/components/theme-toggle";
import { PersonalSeasonalControl, SeasonalThemeControl } from "@/components/seasonal-theme";
import { SignOutButton } from "@/components/sign-out-button";
import { PageHelp } from "./page-help";
import { NotificationCenter, type NotificationSettingsHandle } from "@/components/notification-center";
import { createClient } from "@/lib/supabase/browser";
import { watchAuthChanges } from "@/lib/auth-tab-sync";
import type { NavItem } from "@/lib/navigation";
import type { Role } from "@/lib/rbac";
import { clearListReturn } from "@/lib/list-return";
import { textSizeCookie, textSizeOptions, type TextSize } from "@/lib/text-size";

const mobileMenuQuery = "(max-width: 760px), (max-width: 950px) and (max-height: 480px) and (orientation: landscape)";

const pinnedMenuQuery = "(min-width: 1180px) and (min-height: 501px)";

const textSizeLabels = { small: "textSizeSmall", default: "textSizeDefault", large: "textSizeLarge",
  larger: "textSizeLarger", largest: "textSizeLargest" } as const;

function applyTextSize(size: TextSize) {
  document.documentElement.dataset.textSize = size;
  const secure = location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${textSizeCookie}=${size}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

function NavigationTools({ initialTextSize, canManageSeasonal, expanded, onToggle, onOpenNotifications }: {
  initialTextSize: TextSize;
  canManageSeasonal: boolean;
  expanded: boolean;
  onToggle: () => void;
  onOpenNotifications?: () => void;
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
      {/* React hoists the active color into the document head across navigation. */}
      <meta name="theme-color" content={theme === "dark" ? "#14161a" : "#faf9f6"} />
      <button className="nav-preferences-toggle" type="button" onClick={onToggle} aria-expanded={expanded}
        aria-controls="nav-preferences-controls" aria-labelledby="nav-preferences-title" aria-describedby="nav-preferences-summary">
        <Settings2 size={18} aria-hidden="true" />
        <span id="nav-preferences-title">{t("navPreferences")}</span>
        <span id="nav-preferences-summary" className="nav-preferences-summary">
          {locale === "ko" ? "KOR" : "ENG"} · {t(theme === "dark" ? "navThemeDark" : "navThemeLight")} · {t(textSizeLabels[textSize])}
        </span>
        <ChevronDown className="nav-preferences-chevron" size={17} aria-hidden="true" />
      </button>
      <div className="nav-preferences-controls" id="nav-preferences-controls" hidden={!expanded}>
        <div className="navigation-tools nav-preferences-appearance">
          <div className="nav-preference" role="group" aria-labelledby="nav-language-label">
            <span className="nav-preference-label" id="nav-language-label">{t("navLanguage")}</span>
            <div className="nav-preference-track"><LanguageToggle compact /></div>
          </div>
          <div className="nav-preference" role="group" aria-labelledby="nav-theme-label">
            <span className="nav-preference-label" id="nav-theme-label">{t("navDisplay")}</span>
            <div className="nav-preference-track">
              <ThemeToggle compact theme={theme} onToggle={toggleTheme} />
              <PersonalSeasonalControl compact />
            </div>
          </div>
        </div>
        <div className="nav-preference nav-text-size" role="group" aria-labelledby="nav-text-size-label">
          <span id="nav-text-size-label">{t("textSize")}</span>
          <div className="nav-text-size-options">
            {textSizeOptions.map(size => (
              <button key={size} type="button" data-size={size} aria-label={t(textSizeLabels[size])} aria-pressed={textSize === size} onClick={() => changeTextSize(size)}>
                <span className="nav-size-sample" aria-hidden="true">{locale === "ko" ? "가" : "A"}</span>
              </button>
            ))}
          </div>
        </div>
        {onOpenNotifications && <button className="nav-settings-link" type="button" onClick={onOpenNotifications}>
          <Bell size={18} aria-hidden="true" /><span>{t("inboxSettings")}</span><ChevronRight size={16} aria-hidden="true" />
        </button>}
        {canManageSeasonal && <div className="nav-preference nav-site-season" role="group" aria-label={t("seasonalGlobal")}>
          <span className="nav-preference-label">{t("seasonalGlobal")}</span>
          <div className="nav-preference-track"><SeasonalThemeControl compact /></div>
        </div>}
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
  return <div className="navigation-tools header-account-tool" lang={locale}>
    {signedIn ? <SignOutButton enabled={authEnabled} compact /> :
      <Link className="nav-tool nav-tool-account" href="/#sign-in" prefetch={false} onNavigate={onNavigate} aria-label={t("signIn")} title={t("signIn")} data-tooltip={t("signIn")}>
        <LogIn size={18} aria-hidden="true" />
      </Link>}
  </div>;
}

function NavigationBrand({ onNavigate }: { onNavigate: () => void }) {
  return <BrandLink onNavigate={onNavigate}><span className="newave-logo" aria-hidden="true" /></BrandLink>;
}

export function NavigationMenu({ items, signedIn, authEnabled, initialTextSize, canManageSeasonal, inboxMember, role }: {
  inboxMember?: string;
  role?: Role | null;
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
  const notificationSettings = useRef<NotificationSettingsHandle>(null);
  const openedPath = useRef("");
  const [mode, setMode] = useState<"closed" | "desktop" | "mobile">("closed");
  const [preferencesOpen, setPreferencesOpen] = useState(false);
  const [pinned, setPinned] = useState(false);
  const [sessionEnded, setSessionEnded] = useState(false);
  const [checkingAccess, refreshAccess] = useTransition();
  const accountSignedIn = signedIn && !sessionEnded;
  const visibleItems = sessionEnded ? items.filter(item => item.public) : items;

  function closeMenu() {
    dialog.current?.close();
  }

  function navigateFromMenu() {
    if (!pinned) closeMenu();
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
    panel.scrollTop = 0;
  }

  useEffect(() => {
    const media = window.matchMedia(mobileMenuQuery);
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape" && dialog.current?.open && dialog.current.dataset.mode === "desktop") closeMenu();
    };
    const closeOutside = (event: PointerEvent) => {
      if (dialog.current?.open && dialog.current.dataset.mode === "desktop" && dialog.current.dataset.pinned !== "true" && event.target instanceof Element && !event.target.closest(".sidebar")) closeMenu();
    };
    const wide = window.matchMedia(pinnedMenuQuery);
    function unpinOnResize() { if (!wide.matches) setPinned(false); }
    wide.addEventListener("change", unpinOnResize);
    media.addEventListener("change", closeMenu);
    document.addEventListener("keydown", closeOnEscape);
    document.addEventListener("pointerdown", closeOutside);
    return () => {
      wide.removeEventListener("change", unpinOnResize);
      media.removeEventListener("change", closeMenu);
      document.removeEventListener("keydown", closeOnEscape);
      document.removeEventListener("pointerdown", closeOutside);
    };
  }, []);

  useEffect(() => {
    if (openedPath.current !== pathname && !pinned) closeMenu();
  }, [pathname, pinned]);

  useEffect(() => {
    if (mode === "closed") return;
    const frame = requestAnimationFrame(() => revealCurrentNav(dialog.current?.querySelector("nav") ?? null));
    return () => cancelAnimationFrame(frame);
  }, [mode, pathname, pinned]);

  useEffect(() => {
    if (authEnabled) return watchAuthChanges();
  }, [authEnabled]);

  useEffect(() => {
    if (!accountSignedIn || !authEnabled || checkingAccess) return;
    let wasHidden = document.hidden;
    let refreshStarted = false;
    const visibilityChanged = () => {
      const hidden = document.hidden;
      const returned = wasHidden && !hidden;
      wasHidden = hidden;
      if (!returned || refreshStarted || !dialog.current?.open || !navigator.onLine) return;
      // Keep the current menu mounted until fresh permissions arrive.
      refreshStarted = true;
      refreshAccess(() => router.refresh());
    };
    document.addEventListener("visibilitychange", visibilityChanged);
    return () => document.removeEventListener("visibilitychange", visibilityChanged);
  }, [accountSignedIn, authEnabled, checkingAccess, router]);

  useEffect(() => {
    if (!signedIn || !authEnabled) return;
    const { data: { subscription } } = createClient().auth.onAuthStateChange(event => {
      if (event !== "SIGNED_OUT") return;
      setSessionEnded(true);
      clearListReturn();
      closeMenu();
      router.refresh();
    });
    return () => subscription.unsubscribe();
  }, [signedIn, authEnabled, router]);

  const account = <NavigationAccount signedIn={accountSignedIn} authEnabled={authEnabled} onNavigate={closeMenu} />;
  return <>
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
          {accountSignedIn && inboxMember && <NotificationCenter key={inboxMember} closeMenu={closeMenu} settingsRef={notificationSettings} />}
          {mode !== "mobile" && account}
        </div>
      </div>
      <dialog ref={dialog} className="sidebar-menu" id="navigation-panel" data-mode={mode} aria-label={t("mainMenu")} data-pinned={pinned && mode === "desktop" ? "true" : undefined} onClose={() => { setMode("closed"); setPinned(false); }}>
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
        {mode === "desktop" && <button className="nav-pin" type="button" aria-pressed={pinned} onClick={() => {
          openedPath.current = pathname;
          setPinned(value => !value);
        }}>
          {pinned ? <PanelLeftClose size={18} aria-hidden="true" /> : <PanelLeft size={18} aria-hidden="true" />}
          {t(pinned ? "navUnpinSidebar" : "navPinSidebar")}
        </button>}
        <MobileAwareNav items={visibleItems} onNavigate={navigateFromMenu} role={accountSignedIn ? role : null} />
        <NavigationTools initialTextSize={initialTextSize}
          canManageSeasonal={canManageSeasonal && accountSignedIn}
          expanded={preferencesOpen} onToggle={() => setPreferencesOpen(value => !value)}
          onOpenNotifications={accountSignedIn && inboxMember ? () => notificationSettings.current?.openSettings() : undefined} />
      </dialog>
    </NavigationRegion>
    <Suspense fallback={null}><NavigationLocation items={visibleItems} /></Suspense>
    <Suspense fallback={null}>
      <PageHelp items={visibleItems} signedIn={accountSignedIn} closeMenu={closeMenu} />
    </Suspense>
  </>;
}
