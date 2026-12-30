"use client";

import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/language-provider";
import { seasonalConfig } from "@/lib/seasonal-theme";
import styles from "./new-year-greeting.module.css";

const messages = {
  eve: {
    ko: ["여기까지 도우신", "주님께 감사하며", "사무엘상 7장 12절"],
    en: ["With thanks to God", "who led us here", "1 Samuel 7:12"],
  },
  dawn: {
    ko: ["새 일을 행하실", "주님을 바라보며", "이사야 43장 19절"],
    en: ["Looking to God", "for a new beginning", "Isaiah 43:19"],
  },
};

export function NewYearGreeting() {
  const { locale } = useLanguage();
  // GuestCover is also the sign-in gate for protected routes.
  if (usePathname() !== "/") return null;

  return (
    <div className={styles.banner} lang={locale}>
      {(["eve", "dawn"] as const).map(scene => {
        const [opening, closing, reference] = messages[scene][locale];
        const date = seasonalConfig.newYear[scene];
        return (
          <div className={styles[scene]} key={scene}>
            <time dateTime={date}>{date.replaceAll("-", ". ")}</time>
            <div className={styles.message}>{opening}<br /><strong>{closing}</strong></div>
            <span className={styles.reference}>{reference}</span>
          </div>
        );
      })}
    </div>
  );
}
