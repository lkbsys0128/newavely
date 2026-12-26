"use client";

import { useLanguage } from "@/components/language-provider";
import styles from "./dashboard-birthdays.module.css";

export type DashboardBirthdayList = {
  month: number;
  members: { name: string; day: number }[];
};

export function DashboardBirthdays({ data }: { data: DashboardBirthdayList }) {
  const { locale, t } = useLanguage();
  const formatBirthday = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    month: "long",
    day: "numeric",
    timeZone: "UTC",
  });

  return (
    <section className={styles.section} aria-labelledby="dashboard-birthdays-title" lang={locale}>
      <h2 id="dashboard-birthdays-title">{t("dashboardBirthdaysTitle")}</h2>
      {data.members.length ? (
        <ul className={styles.list}>
          {data.members.map(({ name, day }, index) => (
            <li key={index}>
              <span>{formatBirthday.format(new Date(Date.UTC(2000, data.month - 1, day)))}</span>
              <strong>{name}</strong>
            </li>
          ))}
        </ul>
      ) : (
        <p className="meta">{t("dashboardBirthdaysEmpty")}</p>
      )}
    </section>
  );
}
