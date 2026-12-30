"use client";

import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Moon, Sun } from "lucide-react";
import { readNewYearPreview } from "@/lib/seasonal-theme";
import { preferredTheme, themeKeys, type Theme } from "@/lib/theme-preference";

function applyTheme(theme: Theme) {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme;
}

export function useThemeSetting() {
  const [theme, setTheme] = useState<Theme>("light");

  const sessionChoice = useRef<{ theme: Theme; phase?: string } | undefined>(undefined);

  useEffect(() => {
    function sync() {
      const next = preferredTheme(themeKeys, Boolean(readNewYearPreview()), sessionChoice.current);
      setTheme(next);
      applyTheme(next);
    }
    sync();
    // Reuse the seasonal clock for midnight and resumed tabs.
    const observer = new MutationObserver(sync);
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-holiday-scheme"] });
    function onStorage(event: StorageEvent) {
      if (event.key !== null && event.key !== themeKeys.preference && event.key !== themeKeys.override) return;
      sessionChoice.current = undefined;
      sync();
    }
    window.addEventListener("storage", onStorage);
    return () => {
      observer.disconnect();
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    applyTheme(nextTheme);
    if (readNewYearPreview()) return;
    const phase = document.documentElement.dataset.holidayScheme;
    try {
      localStorage.setItem(themeKeys.preference, nextTheme);
      // Only an explicit choice during this phase overrides its first-visit default.
      if (phase === "light" || phase === "dark") localStorage.setItem(themeKeys.override, phase);
      sessionChoice.current = undefined;
    } catch {
      sessionChoice.current = { theme: nextTheme, phase };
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
