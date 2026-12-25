"use client";

import { useEffect, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { Moon, Sun } from "lucide-react";

type Theme = "light" | "dark";

const storageKey = "newavely-theme";

function getInitialTheme(): Theme {
  if (typeof window === "undefined") {
    return "dark";
  }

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

  useEffect(() => {
    const initialTheme = getInitialTheme();
    // Match the pre-hydration theme script after the server's stable initial render.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setTheme(initialTheme);
    applyTheme(initialTheme);
  }, []);

  function toggleTheme() {
    const nextTheme = theme === "dark" ? "light" : "dark";
    setTheme(nextTheme);
    try { window.localStorage.setItem(storageKey, nextTheme); } catch {}
    applyTheme(nextTheme);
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
