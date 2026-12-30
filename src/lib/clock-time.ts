import type { Locale } from "./i18n";

// Schedules are already Seattle wall times. Never shift them into the device timezone.
export function formatClockTime(value: string | undefined, locale: Locale, style: "schedule" | "cue" = "schedule") {
  if (!value) return "";
  const match = /^([01]\d|2[0-3]):([0-5]\d)(?::([0-5]\d))?$/.exec(value);
  if (!match) return value;
  const [, hh, mm, ss] = match;
  const hour = Number(hh);
  const h = hour % 12 || 12;
  const seconds = ss && ss !== "00" ? ":" + ss : "";
  const numeric = style === "cue" || seconds || mm !== "00" ? h + ":" + mm + seconds : String(h);
  if (locale === "en") return numeric + (hour < 12 ? " AM" : " PM");
  const period = hour < 12 ? "오전 " : "오후 ";
  if (style === "cue" || seconds) return period + numeric;
  return period + h + "시" + (mm === "00" ? "" : " " + Number(mm) + "분");
}
