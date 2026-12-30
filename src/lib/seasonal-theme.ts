export type SeasonalPreference = "auto" | "on" | "off";
export type SeasonalThemeId = "christmas";
export const seasonalPersonalStorageKey = "newavely-seasonal-personal-v1";
export function parsePersonalSeasonalPreference(value: unknown): "on" | "off" | null {
  return value === "on" || value === "off" ? value : null;
}

export const seasonalConfig = {
  timeZone: "America/Los_Angeles",
  defaultTheme: "christmas" as SeasonalThemeId,
  newYear: { start: "2026-12-29", eve: "2026-12-31", dawn: "2027-01-01" },
  themes: [{ id: "christmas" as SeasonalThemeId, months: [12] }],
};

export function isSeasonalThemeExcluded(pathname: string) {
  return pathname === "/bulletin/sermon" || pathname.startsWith("/bulletin/sermon/");
}

export function parseSeasonalPreference(value: unknown): SeasonalPreference {
  return value === "on" || value === "off" ? value : "auto";
}

// Only the preview deployment marks its document. Never persist a preview choice.
export function readNewYearPreview() {
  if (document.documentElement.dataset.seasonPreview !== "true" || location.pathname !== "/") return null;
  const scene = new URLSearchParams(location.search).get("newYear");
  return scene === "eve" || scene === "dawn" ? scene : null;
}

// Also embedded in the first-paint script. Keep the calendar calculation self-contained.
function calendarScene(date: Date, preference: SeasonalPreference, config: typeof seasonalConfig, preview: "eve" | "dawn" | null) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: config.timeZone, year: "numeric", month: "2-digit", day: "2-digit",
  }).formatToParts(date);
  const part = (name: string) => parts.find(item => item.type === name)?.value;
  const seattleDate = `${part("year")}-${part("month")}-${part("day")}`;
  const { start, eve, dawn } = config.newYear;
  const newYear = preview ?? (seattleDate >= start && seattleDate <= eve ? "eve" : seattleDate === dawn ? "dawn" : "none");
  // Only the January 1 reset or an explicit preview can override the saved theme.
  const holidayScheme = newYear === "dawn" ? "light" : preview === "eve" ? "dark" : "none";
  if (!preview && preference === "off") return { season: "none", newYear: "none", holidayScheme, seattleDate } as const;
  // Both holiday scenes share the winter waterfront, including on January 1.
  const season = preference === "on" || newYear !== "none" ? config.defaultTheme
    : config.themes.find(theme => theme.months.includes(Number(part("month"))))?.id ?? "none";
  return { season, newYear, holidayScheme, seattleDate } as const;
}

export function resolveSeasonalScene(date: Date, preference: SeasonalPreference = "auto", preview: "eve" | "dawn" | null = null) {
  return calendarScene(date, preference, seasonalConfig, preview);
}

export function resolveSeasonalTheme(date: Date, preference: SeasonalPreference = "auto") {
  return resolveSeasonalScene(date, preference).season;
}

// Runs before first paint; only fixed configuration is interpolated, never user input.
export function seasonalBootstrapScript(value: SeasonalPreference = "auto") {
  return `(() => {
    let preference = ${JSON.stringify(parseSeasonalPreference(value))};
    try {
      const personal = localStorage.getItem(${JSON.stringify(seasonalPersonalStorageKey)});
      if (personal === "on" || personal === "off") preference = personal;
    } catch {}
    if (typeof location !== "undefined" && (${isSeasonalThemeExcluded.toString()})(location.pathname)) preference = "off";
    const preview = (${readNewYearPreview.toString()})();
    const scene = (${calendarScene.toString()})(new Date(), preference, ${JSON.stringify(seasonalConfig)}, preview);
    Object.assign(document.documentElement.dataset, scene);
  })();`;
}
