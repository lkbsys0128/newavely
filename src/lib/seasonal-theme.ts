export type SeasonalPreference = "auto" | "on" | "off";
export type SeasonalThemeId = "christmas";
export const seasonalPersonalStorageKey = "newavely-seasonal-personal-v1";
export function parsePersonalSeasonalPreference(value: unknown): "on" | "off" | null {
  return value === "on" || value === "off" ? value : null;
}

export const seasonalConfig = {
  timeZone: "America/Los_Angeles",
  defaultTheme: "christmas" as SeasonalThemeId,
  themes: [{ id: "christmas" as SeasonalThemeId, months: [12] }],
};

export function isSeasonalThemeExcluded(pathname: string) {
  return pathname === "/bulletin/sermon" || pathname.startsWith("/bulletin/sermon/");
}

export function parseSeasonalPreference(value: unknown): SeasonalPreference {
  return value === "on" || value === "off" ? value : "auto";
}

export function resolveSeasonalTheme(date: Date, preference: SeasonalPreference = "auto"): SeasonalThemeId | "none" {
  if (preference === "off") return "none";
  if (preference === "on") return seasonalConfig.defaultTheme;
  const month = Number(new Intl.DateTimeFormat("en-US", { timeZone: seasonalConfig.timeZone, month: "numeric" }).format(date));
  return seasonalConfig.themes.find(theme => theme.months.includes(month))?.id ?? "none";
}

// Runs before first paint; only fixed configuration is interpolated, never user input.
export function seasonalBootstrapScript(value: SeasonalPreference = "auto") {
  return `(() => {
    if (typeof location !== "undefined" && (${isSeasonalThemeExcluded.toString()})(location.pathname)) {
      document.documentElement.dataset.season = "none";
      return;
    }
    let preference = ${JSON.stringify(parseSeasonalPreference(value))};
    try {
      const personal = localStorage.getItem(${JSON.stringify(seasonalPersonalStorageKey)});
      if (personal === "on" || personal === "off") preference = personal;
    } catch {}
    const month = Number(new Intl.DateTimeFormat("en-US", { timeZone: ${JSON.stringify(seasonalConfig.timeZone)}, month: "numeric" }).format(new Date()));
    const themes = ${JSON.stringify(seasonalConfig.themes)};
    document.documentElement.dataset.season = preference === "off" ? "none" : preference === "on" ? ${JSON.stringify(seasonalConfig.defaultTheme)} : (themes.find(theme => theme.months.includes(month))?.id || "none");
  })();`;
}
