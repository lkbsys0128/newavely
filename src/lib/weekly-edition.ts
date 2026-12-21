import { validBulletinDate } from "./bulletin";

const shortDayFormat = {
  ko: new Intl.DateTimeFormat("ko-KR", { month: "long", day: "numeric", weekday: "short", timeZone: "UTC" }),
  en: new Intl.DateTimeFormat("en-US", { month: "long", day: "numeric", weekday: "short", timeZone: "UTC" }),
};

export function editionDayLabel(value: string, locale: "ko" | "en") {
  return validBulletinDate(value) ? shortDayFormat[locale].format(new Date(`${value}T12:00:00Z`)) : "";
}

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
