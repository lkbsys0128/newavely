"use client";

import { useLanguage } from "@/components/language-provider";
import { CakeSlice } from "lucide-react";
import styles from "./dashboard-birthdays.module.css";

export type DashboardBirthdayList = {
  month: number;
  members: { name: string; day: number }[];
};

export function DashboardBirthdays({ data, compactOnMobile = false }: { data: DashboardBirthdayList | null; compactOnMobile?: boolean }) {
  const { locale, t } = useLanguage();
  const language = locale === "ko" ? "ko-KR" : "en-US";
  const formatBirthday = new Intl.DateTimeFormat(language, {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });
  const month = data ? new Intl.DateTimeFormat(language, { month: "short", timeZone: "UTC" })
    .format(new Date(Date.UTC(2000, data.month - 1, 1))) : "";
  const birthdaysByDay = new Map<number, string[]>();
  for (const { day, name } of data?.members ?? []) {
    const names = birthdaysByDay.get(day);
    if (names) names.push(name);
    else birthdaysByDay.set(day, [name]);
  }

  return (
    <section className={compactOnMobile ? `${styles.section} ${styles.compact}` : styles.section} aria-labelledby="dashboard-birthdays-title" lang={locale}>
      <header className={styles.header}>
        <h2 id="dashboard-birthdays-title"><CakeSlice size={20} aria-hidden="true" />{t("dashboardBirthdaysTitle")}</h2>
        {data && data.members.length > 0 && <span className={styles.count}>
          {t("dashboardBirthdaysCount").replace("{count}", new Intl.NumberFormat(language).format(data.members.length))}
        </span>}
      </header>
      {data && birthdaysByDay.size ? (
        <ul className={styles.list} role="list">
          {[...birthdaysByDay].map(([day, names]) => (
            <li key={day}>
              <time className={styles.date} dateTime={`${String(data.month).padStart(2, "0")}-${String(day).padStart(2, "0")}`}>
                <span className={styles.month} aria-hidden="true">{month}</span>
                <span className={styles.day} aria-hidden="true">{day}</span>
                <span className={styles.accessibleDate}>{formatBirthday.format(new Date(Date.UTC(2000, data.month - 1, day)))}</span>
              </time>
              <ul className={styles.names} role="list">
                {names.map((name, index) => <li key={index}>{name}</li>)}
              </ul>
            </li>
          ))}
        </ul>
      ) : (
        <p className={styles.empty}>{t(data ? "dashboardBirthdaysEmpty" : "communityHomeUnavailable")}</p>
      )}
    </section>
  );
}
