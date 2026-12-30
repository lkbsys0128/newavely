"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

const storageKey = "newavely-theme";

function getInitialTheme(sessionChoice: Theme | null = null): Theme {
  if (typeof window === "undefined") {
    return "dark";
  }

  const { holidayScheme } = document.documentElement.dataset;
  if (holidayScheme === "light" || holidayScheme === "dark") return holidayScheme;
  if (sessionChoice) return sessionChoice;

  try {
    const savedTheme = window.localStorage.getItem(storageKey);
    if (savedTheme === "light" || savedTheme === "dark") return savedTheme;
  } catch {}

  return "dark";
}

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function useThemeSetting() {
  const [theme, setTheme] = useState<Theme>("dark");

  const sessionChoice = useRef<Theme | null>(null);

  useEffect(() => {
    function sync() {
      const next = getInitialTheme(sessionChoice.current);
      setTheme(next);
      applyTheme(next);
    }
    sync();
    // Reuse the seasonal clock for midnight and resumed tabs.
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-holiday-scheme"] });
    return () => observer.disconnect();
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    applyTheme(nextTheme);
    // A holiday toggle lasts until reload or midnight. Keep the usual choice intact.
    const { holidayScheme } = document.documentElement.dataset;
    if (holidayScheme === "light" || holidayScheme === "dark") return;
    try {
      window.localStorage.setItem(storageKey, nextTheme);
      sessionChoice.current = null;
    } catch {
      sessionChoice.current = nextTheme;
    }
  }

  return { theme, toggleTheme };
}

export function ThemeToggle({ theme, onToggle, compact = false }: {
  theme: Theme;
  onToggle: () => void;
  compact?: boolean;
}) {
  const { t, locale } = useLanguage();
  const isDark = theme === "dark";

  return (
    <button
      lang={locale}
      aria-label={t(isDark ? "switchLight" : "switchDark")}
      aria-pressed={isDark}
      className={compact ? "nav-tool" : "theme-toggle"}
      title={compact ? t(isDark ? "switchLight" : "switchDark") : undefined}
      data-tooltip={compact ? t(isDark ? "switchLight" : "switchDark") : undefined}
      onClick={onToggle}
      type="button"
    >
      {compact ? (isDark ? <Moon size={18} aria-hidden="true" /> : <Sun size={18} aria-hidden="true" />) : <><span className="theme-toggle-copy">{t(isDark ? "dark" : "light")}</span>
      <span className="theme-toggle-switch" aria-hidden="true">
        <span />
      </span>
      </>}
    </button>
  );
}
