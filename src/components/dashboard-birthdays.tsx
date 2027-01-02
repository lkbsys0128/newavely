"use client";

import { usePageDisclosure } from "@/lib/page-return";
import { MemberName } from "@/components/member-name";
import { useLanguage } from "@/components/language-provider";
import { CakeSlice, ChevronDown } from "lucide-react";
import styles from "./dashboard-birthdays.module.css";

export type DashboardBirthdayList = {
  month: number;
  members: { name: string; day: number }[];
};

export function DashboardBirthdays({ data, today }: { data: DashboardBirthdayList | null; today?: string }) {
  const [expanded, setExpanded] = usePageDisclosure("birthdays", false);
  const { locale, t } = useLanguage();
  const language = locale === "ko" ? "ko-KR" : "en-US";
  const formatBirthday = new Intl.DateTimeFormat(language, {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const shortDate = new Intl.DateTimeFormat(language, { month: "short", day: "numeric", timeZone: "UTC" });
  const birthdaysByDay = new Map<number, string[]>();
  for (const { day, name } of data?.members ?? []) {
    const names = birthdaysByDay.get(day);
    if (names) names.push(name);
    else birthdaysByDay.set(day, [name]);
  }

  const days = [...birthdaysByDay].sort(([a], [b]) => a - b);
  // Start with today or the next birthday, filling short weeks from earlier dates.
  const todayDay = data && data.month === Number(today?.slice(5, 7)) ? Number(today?.slice(8)) : 1;
  const next = days.findIndex(([day]) => day >= todayDay);
  const start = Math.max(0, Math.min(next < 0 ? days.length : next, days.length - 3));
  const shown = expanded ? days : days.slice(start, start + 3);

  return (
    <section className={styles.section} aria-labelledby="dashboard-birthdays-title" lang={locale}>
      <header className={styles.header}>
        <h2 id="dashboard-birthdays-title"><CakeSlice size={20} aria-hidden="true" />{t("dashboardBirthdaysTitle")}</h2>
        {data && data.members.length > 0 && <span className={styles.count}>
          {t("dashboardBirthdaysCount").replace("{count}", new Intl.NumberFormat(language).format(data.members.length))}
        </span>}
      </header>
      {data && birthdaysByDay.size ? (
        <ul className={styles.list} id="home-birthday-days" role="list">
          {shown.map(([day, names]) => {
            const date = new Date(Date.UTC(2000, data.month - 1, day));
            const monthDay = date.toISOString().slice(5, 10);
            const isToday = today?.slice(5) === monthDay;
            return <li key={day}>
              <time className={styles.date} dateTime={monthDay} aria-current={isToday ? "date" : undefined}>
                <span aria-hidden="true">{shortDate.format(date)}</span>
                <span className={styles.accessibleDate}>{formatBirthday.format(date)}</span>
                {isToday && <strong>{t("bulletinCalendarToday")}</strong>}
              </time>
              <ul className={styles.names} role="list">
                {names.map((name, index) => <li key={index}><MemberName name={name} /></li>)}
              </ul>
            </li>;
          })}
        </ul>
      ) : (
        <p className={styles.empty}>{t(data ? "dashboardBirthdaysEmpty" : "communityHomeUnavailable")}</p>
      )}
      {days.length > 3 && <button type="button" className={styles.more} aria-expanded={expanded}
        aria-controls="home-birthday-days" onClick={() => setExpanded(value => !value)}>
        {t(expanded ? "homeFewerBirthdays" : "homeAllBirthdays")}<ChevronDown size={16} aria-hidden />
      </button>}
    </section>
  );
}
