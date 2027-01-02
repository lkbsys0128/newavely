"use client";

import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";
import art from "./bulletin-art.module.css";
import styles from "./seasonal-greeting.module.css";

// Short reflections paired with the Scripture scene on each monthly cover.
const monthly = {
  "02": { ko: ["주님이 품으신 대로", "서로를 품어요", "로마서 15장 7절"],
    en: ["Welcome each other", "as Christ welcomed us", "Romans 15:7"] },
  "03": { ko: ["빈 무덤의 아침", "주님이 살아나셨네", "누가복음 24장 6절"],
    en: ["The tomb is empty", "Christ is risen", "Luke 24:6"] },
  "04": { ko: ["감람잎 하나에", "새 소망이 돋아요", "창세기 8장 11절"],
    en: ["An olive leaf", "a sign of new hope", "Genesis 8:11"] },
  "05": { ko: ["나의 목자 되신 주님", "푸른 풀밭에 쉬게 하시네", "시편 23편 1–2절"],
    en: ["My Shepherd leads me", "to rest in green fields", "Psalm 23:1–2"] },
  "06": { ko: ["주님의 한마디에", "바다가 잠잠해지네", "마가복음 4장 39절"],
    en: ["At the voice of Jesus", "the sea grows still", "Mark 4:39"] },
  "07": { ko: ["보리떡 다섯 개로", "모두를 먹이신 예수님", "요한복음 6장 9–11절"],
    en: ["Five loaves, two fish", "Jesus feeds the crowd", "John 6:9–11"] },
  "08": { ko: ["별이 가득한 밤", "주님의 약속을 기억해요", "창세기 15장 5절"],
    en: ["Under countless stars", "remember His promise", "Genesis 15:5"] },
  "09": { ko: ["주님 안에 머물러", "풍성한 열매를 맺어요", "요한복음 15장 5절"],
    en: ["Stay close to Jesus", "and bear much fruit", "John 15:5"] },
  "10": { ko: ["한 걸음씩 걸을 때", "말씀이 내 길을 밝히네", "시편 119편 105절"],
    en: ["With every step", "Your word lights my way", "Psalm 119:105"] },
  "11": { ko: ["눈물로 뿌린 씨앗", "기쁨으로 거두리라", "시편 126편 5–6절"],
    en: ["Seeds sown in tears", "a harvest of joy", "Psalm 126:5–6"] },
};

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
        {Object.entries(monthly).map(([month, copy]) => {
          const [opening, closing, reference] = copy[locale];
          return (
            <div className={`${styles.monthly} ${art.cover}`} data-month={month} key={month}>
              <div className={styles.message}>{opening}<br /><strong>{closing}</strong></div>
              <span className={styles.reference}>{reference}</span>
            </div>
          );
        })}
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
