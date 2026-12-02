"use client";

import Image from "next/image";
import { PrayerEntryLinks } from "@/components/prayer-entry-links";
import { useLanguage } from "@/components/language-provider";
import { formatPrayerDate, type PrayerMeeting } from "@/lib/prayer-meetings";

export function PrayerProgram({ meeting }: { meeting: PrayerMeeting }) {
  const { t, locale } = useLanguage();
  return <article className="web-bulletin prayer-worship-program" aria-labelledby="prayer-program-date">
    <header className="web-bulletin-title" lang={locale}>
      <Image src="/newave-icon.png" alt="" width={32} height={38} />
      <p>{t("community")}</p>
      <h2 id="prayer-program-date"><time dateTime={meeting.event_date}>{formatPrayerDate(meeting.event_date, locale)}</time></h2>
      <p className="web-bulletin-date"><span>{meeting.entries.length}{locale === "ko" ? "" : " "}{t("orderItems")}</span></p>
    </header>
    <section className="prayer-worship-section" aria-labelledby="prayer-order-title">
      <h3 id="prayer-order-title" lang={locale}>{t("prayerOrder")}</h3>
      <ol className="prayer-worship-list">{meeting.entries.map((entry, index) => <li className="prayer-worship-row" key={index}>
        <div className="web-bulletin-row-heading"><h4><span className="web-bulletin-sequence" aria-hidden="true">{String(index + 1).padStart(2, "0")}</span><span>{entry.title}</span></h4></div>
        <div className="prayer-worship-content">
          {entry.detail ? <p>{entry.detail}</p> : null}
          <PrayerEntryLinks entry={entry} />
        </div>
      </li>)}</ol>
    </section>
  </article>;
}
