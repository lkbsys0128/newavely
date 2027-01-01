import { readNewYearPreview, seasonalConfig } from "./seasonal-theme";

export type Theme = "light" | "dark";
export const themeKeys = {
  preference: "newavely-theme",
  // A later campaign must start with its own defaults.
  override: "newavely-theme-override-" + seasonalConfig.newYear.lightReset,
};

// This function also runs before first paint. Keep all dependencies explicit.
export function preferredTheme(keys: typeof themeKeys, preview: boolean, session?: { theme: Theme; phase?: string }): Theme {
  const phase = document.documentElement.dataset.holidayScheme;
  const holiday = phase === "light" || phase === "dark";
  if (preview && holiday) return phase;
  if (session && (!holiday || session.phase === phase)) return session.theme;
  try {
    const saved = localStorage.getItem(keys.preference);
    if (saved === "light" || saved === "dark") {
      if (!holiday || localStorage.getItem(keys.override) === phase) return saved;
    }
  } catch { /* Storage can be disabled by the browser. */ }
  return holiday ? phase : "light";
}

export function themeBootstrapScript() {
  return `(() => {
    const root = document.documentElement;
    const preview = Boolean((${readNewYearPreview.toString()})());
    const theme = (${preferredTheme.toString()})(${JSON.stringify(themeKeys)}, preview);
    root.dataset.theme = theme;
    root.style.colorScheme = theme;
  })();`;
}
