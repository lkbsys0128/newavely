"use client";

import { createContext, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { localeCookie, parseLocale, translate, type Locale, type MessageKey } from "@/lib/i18n";

const LanguageContext = createContext<{ locale: Locale; setLocale: (locale: Locale) => void }>({ locale: "ko", setLocale: () => {} });
export function LanguageProvider({ initialLocale, children }: { initialLocale: Locale; children: React.ReactNode }) {
  const [locale, setLocale] = useState(initialLocale);
  useEffect(() => {
    function sync(event: StorageEvent) {
      if (event.key === localeCookie && event.newValue) setLocale(parseLocale(event.newValue));
    }
    window.addEventListener("storage", sync);
    return () => window.removeEventListener("storage", sync);
  }, []);
  useEffect(() => { document.documentElement.lang = locale; }, [locale]);
  function change(next: Locale) {
    setLocale(next);
    document.cookie = `${localeCookie}=${next}; Path=/; Max-Age=31536000; SameSite=Lax${location.protocol === "https:" ? "; Secure" : ""}`;
    try { localStorage.setItem(localeCookie, next); } catch {}
  }
  return <LanguageContext.Provider value={{ locale, setLocale: change }}>{children}</LanguageContext.Provider>;
}
export function useLanguage() {
  const context = useContext(LanguageContext);
  return { ...context, t: (key: MessageKey) => translate(context.locale, key) };
}
export function LocalizedText({ id }: { id: MessageKey }) {
  const { t, locale } = useLanguage();
  return <span lang={locale}>{t(id)}</span>;
}
export function NavigationRegion({ as: Tag = "div", label, className, children }: {
  as?: "aside" | "div"; label: MessageKey; className: string; children: React.ReactNode;
}) {
  const { t, locale } = useLanguage();
  return <Tag className={className} aria-label={t(label)} lang={locale}>{children}</Tag>;
}
export function BrandLink({ children, onNavigate }: { children: React.ReactNode; onNavigate?: () => void }) {
  const { t } = useLanguage();
  return <Link className="brand" href="/" prefetch={false} aria-label={t("home")} onNavigate={onNavigate}>{children}</Link>;
}
export function LanguageToggle({ compact = false }: { compact?: boolean }) {
  const { locale, setLocale, t } = useLanguage();
  if (compact) return <button className="nav-tool nav-tool-language" type="button" lang={locale}
    aria-label={t("switchLanguage")} title={t("switchLanguage")} data-tooltip={t("switchLanguage")}
    onClick={() => setLocale(locale === "ko" ? "en" : "ko")}>{locale === "ko" ? "KOR" : "ENG"}</button>;
  return <div className="language-toggle" role="group" aria-label={t("language")}>
    {(["ko", "en"] as const).map(value => <button key={value} type="button" lang={value}
      aria-label={value === "ko" ? "한국어" : "English"} aria-pressed={locale === value}
      onClick={() => setLocale(value)}>{value === "ko" ? "KOR" : "ENG"}</button>)}
  </div>;
}
