import { validBulletinDate } from "./bulletin";

// A published DATE is a calendar value, not an instant. Never shift it through a browser timezone.
export function editionDateParts(value: string, locale: "ko" | "en") {
  if (!validBulletinDate(value)) return null;
  const date = new Date(`${value}T12:00:00Z`);
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", { ...options, timeZone: "UTC" }).format(date);
  return {
    day: value.slice(8),
    month: format({ month: "long" }),
    weekday: format({ weekday: "long" }),
    year: value.slice(0, 4),
    label: format({ year: "numeric", month: "long", day: "numeric", weekday: "long" }),
  };
}
