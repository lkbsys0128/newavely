"use client";

import { useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { isYearEndBannerDate } from "@/lib/year-end-banner";
import styles from "./year-end-banner.module.css";

const messages = {
  ko: {
    label: "새해 인사",
    alt: "뉴웨이브 공동체 단체사진",
    title: "참 수고 많았어!",
    first: "여기까지 주님의 은혜,",
    second: "앞으로도 주님과 함께.",
  },
  en: {
    label: "New Year greeting",
    alt: "Newave community group photo",
    title: "You’ve come so far!",
    first: "By the Lord’s grace,",
    second: "and onward with Him.",
  },
};

export function YearEndBanner({ today, enabled }: { today: string; enabled: boolean }) {
  const { locale } = useLanguage();
  const [failed, setFailed] = useState(false);
  if (!enabled || failed || !isYearEndBannerDate(today)) return null;
  const message = messages[locale];
  return <section className={styles.banner} aria-label={message.label} lang={locale}>
    <figure className={styles.paper}>
      {/* The image is private; the public Next.js optimizer must not cache it. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img className={styles.photo} src="/api/year-end-photo" alt={message.alt} width={2048} height={1151}
        onError={() => setFailed(true)} decoding="async" />
      <figcaption className={styles.caption}>
        <span className={styles.year}>2026,</span>
        <strong className={styles.title}>{message.title}</strong>
        <span className={styles.message}><span>{message.first}</span><span>{message.second}</span></span>
      </figcaption>
    </figure>
  </section>;
}
