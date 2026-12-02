export type SeasonalPreference = "auto" | "on" | "off";
export type SeasonalThemeId = "christmas";

export const seasonalConfig = {
  timeZone: "America/Los_Angeles",
  storageKey: "newavely-seasonal-theme",
  defaultTheme: "christmas" as SeasonalThemeId,
  themes: [{ id: "christmas" as SeasonalThemeId, months: [12] }],
};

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
export function seasonalBootstrapScript() {
  return `(() => {
    let preference = "auto";
    try { preference = localStorage.getItem(${JSON.stringify(seasonalConfig.storageKey)}) || "auto"; } catch {}
    const month = Number(new Intl.DateTimeFormat("en-US", { timeZone: ${JSON.stringify(seasonalConfig.timeZone)}, month: "numeric" }).format(new Date()));
    const themes = ${JSON.stringify(seasonalConfig.themes)};
    document.documentElement.dataset.season = preference === "off" ? "none" : preference === "on" ? ${JSON.stringify(seasonalConfig.defaultTheme)} : (themes.find(theme => theme.months.includes(month))?.id || "none");
  })();`;
}
