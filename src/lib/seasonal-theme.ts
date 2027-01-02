export type SeasonalPreference = "auto" | "on" | "off";
export type SeasonalThemeId = "christmas" | "easter" | "monthly";
export const seasonalPersonalStorageKey = "newavely-seasonal-personal-v1";
export function parsePersonalSeasonalPreference(value: unknown): "on" | "off" | null {
  return value === "on" || value === "off" ? value : null;
}

export const seasonalConfig = {
  timeZone: "America/Los_Angeles",
  newYear: { start: "12-29", dawnMonth: "01", lightReset: "2027-01-01" },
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
  const monthDay = seattleDate.slice(5);
  const { start, dawnMonth, lightReset } = config.newYear;
  const newYear = preview ?? (monthDay >= start ? "eve" : part("month") === dawnMonth ? "dawn" : "none");
  // Repeat the art annually, but never repeat the one-time 2027 light-mode reset.
  const holidayScheme = preview === "eve" ? "dark" : preview === "dawn" || seattleDate === lightReset ? "light" : "none";
  if (!preview && preference === "off") return { season: "none", newYear: "none", holidayScheme, seattleDate } as const;

  // Gregorian Easter (Meeus/Jones/Butcher). UTC day numbers compare Seattle
  // calendar dates only, without depending on the device zone or DST.
  function easterWeek(year: number, month: number, day: number) {
    const cycle = year % 19;
    const century = Math.floor(year / 100);
    const within = year % 100;
    const correction = Math.floor((century - Math.floor((century + 8) / 25) + 1) / 3);
    const epact = (19 * cycle + century - Math.floor(century / 4) - correction + 15) % 30;
    const weekday = (32 + 2 * (century % 4) + 2 * Math.floor(within / 4) - epact - within % 4) % 7;
    const exception = Math.floor((cycle + 11 * epact + 22 * weekday) / 451);
    const offset = epact + weekday - 7 * exception + 114;
    const sunday = Date.UTC(year, Math.floor(offset / 31) - 1, offset % 31 + 1);
    const elapsed = Date.UTC(year, month - 1, day) - sunday;
    return elapsed >= 0 && elapsed < 7 * 86400000;
  }

  // Both "on" and the site default follow the calendar. The two New Year
  // scenes retain the winter waterfront without its Christmas overlays.
  const season: SeasonalThemeId | "none" = newYear !== "none" || part("month") === "12" ? "christmas"
    : easterWeek(Number(part("year")), Number(part("month")), Number(part("day"))) ? "easter" : "monthly";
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
