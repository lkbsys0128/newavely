import type { ReactNode } from "react";
import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { formatClockTime } from "@/lib/clock-time";
import type { HomeEvent } from "@/lib/community-home";
import { translate, type Locale } from "@/lib/i18n";
import styles from "./upcoming-event-link.module.css";

// The agenda is shared by all events on a day. Only pass the Seattle date.
export function UpcomingEventLink({ event, locale, children }: {
  event: HomeEvent;
  locale: Locale;
  children: ReactNode;
}) {
  const time = event.allDay ? translate(locale, "sermonAllDay") : formatClockTime(event.time, locale);
  const place = event.location?.[locale]?.trim();
  const title = event.title[locale];
  const authoredLanguage = (text: string) => locale === "en" && /[가-힣]/.test(text) ? "ko" : undefined;

  return (
    <Link className={styles.row} href={`/calendar?date=${event.date}#calendar-selected-date`} prefetch={false}>
      {children}
      <span className={styles.text}>
        <strong lang={authoredLanguage(title)}>{title}</strong>
        {(time || place) && <small>
          {time}{time && place ? " · " : null}{place && <span lang={authoredLanguage(place)}>{place}</span>}
        </small>}
        <span className={styles.destination}>{translate(locale, "communityHomeOpenDate")}</span>
      </span>
      <ChevronRight size={16} aria-hidden="true" />
    </Link>
  );
}
