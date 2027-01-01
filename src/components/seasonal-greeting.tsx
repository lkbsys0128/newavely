"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";
import styles from "./seasonal-greeting.module.css";

const messages = {
  christmas: {
    ko: ["우리를 위해", "오신 예수님", "누가복음 2장 11절"],
    en: ["A Savior is born", "for us", "Luke 2:11"],
  },
  easter: {
    ko: ["다시 살아나신", "예수님을 찬양하며", "마태복음 28장 6절"],
    en: ["Christ is risen", "Let us rejoice", "Matthew 28:6"],
  },
  eve: {
    ko: ["여기까지 도우신", "주님께 감사하며", "사무엘상 7장 12절"],
    en: ["With thanks to God", "who led us here", "1 Samuel 7:12"],
  },
  dawn: {
    ko: ["새 일을 행하실", "주님을 바라보며", "이사야 43장 19절"],
    en: ["Looking to God", "for a new beginning", "Isaiah 43:19"],
  },
};

export function SeasonalGreeting({ children }: { children?: ReactNode }) {
  const { locale } = useLanguage();
  const pathname = usePathname();
  // Only the member home supplies its live date. GuestCover also guards other routes.
  if (!children && pathname !== "/") return null;

  return (
    <div className={styles.banner} lang={locale} data-member={children ? "true" : undefined}>
      <div className={styles.landscape}>
        {children}
        {(["christmas", "easter", "eve", "dawn"] as const).map(scene => {
          const [opening, closing, reference] = messages[scene][locale];
          return (
            <div className={styles[scene]} key={scene}>
              <div className={styles.message}>{opening}<br /><strong>{closing}</strong></div>
              <span className={styles.reference}>{reference}</span>
            </div>
          );
        })}
      </div>
    </div>
  );
}
