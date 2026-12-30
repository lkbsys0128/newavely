"use client";

import { PageShare } from "@/components/prayer-share";

import { useEffect, useState } from "react";
import { Clock3, ExternalLink, Pin } from "lucide-react";
import { useLanguage } from "./language-provider";
import { safeBulletinUrl, type BulletinRow } from "@/lib/bulletin-content";
import { announcementStatus, groupAnnouncements, validAnnouncementDate } from "@/lib/bulletin-announcement-priority";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import styles from "./bulletin-announcements.module.css";
import { translatedBulletinRow } from "@/lib/bulletin-translation";

export function BulletinAnnouncements({ rows, date, sharePublished = false }: { rows: BulletinRow[]; date?: string; sharePublished?: boolean }) {
  const { t, locale } = useLanguage();
  const [today, setToday] = useState("");
  useEffect(() => {
    const refresh = () => { if (!document.hidden) setToday(pacificCalendarToday()); };
    refresh();
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", refresh); };
  }, []);
  const { featured, regular } = groupAnnouncements(rows, today);
  const renderRow = (original: BulletinRow, highlighted: boolean) => {
    const row = translatedBulletinRow(original, locale);
    const status = announcementStatus(row, today);
    const url = safeBulletinUrl(row.url);
    const image = safeBulletinUrl(row.image, true);
    const badge = status === "important" ? "bulletinPriorityImportant" : status === "today" ? "bulletinDueToday" : status === "expired" ? "bulletinDeadlinePassed" : "bulletinPriorityDeadline";
    return <article key={row.id} className={styles.item} data-featured={highlighted}>
      {status !== "normal" ? <span className={styles.badge} lang={locale}>{status === "important" ? <Pin size={13} aria-hidden="true" /> : <Clock3 size={13} aria-hidden="true" />}{t(badge)}</span> : null}
      <div style={{display:"flex",alignItems:"center",justifyContent:"space-between",gap:8}}><h4>{row.title}</h4>{sharePublished && <PageShare title={row.title} text={[date,row.title,row.body].filter(Boolean).join("\n\n")} buildLink={origin=>new URL("/bulletin#news",origin).href} />}</div>
      {status !== "normal" && status !== "important" && validAnnouncementDate(row.deadlineDate) ? <p className={styles.deadline}><span lang={locale}>{t("bulletinDeadlineDate")}</span><time dateTime={row.deadlineDate}>{new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", { timeZone: "UTC", month: "long", day: "numeric" }).format(new Date(`${row.deadlineDate}T00:00:00Z`))}</time></p> : null}
      {row.person ? <p className={styles.person}>{row.person}</p> : null}
      {row.body ? <p className={styles.body}>{row.body}</p> : null}
      {image ? <img src={image} alt={row.title} loading="lazy" referrerPolicy="no-referrer" /> : null}
      {url ? <a href={url} target="_blank" rel="noopener noreferrer">{(typeof row.linkLabel === "string" && row.linkLabel.trim()) || t("bulletinAnnouncementDetails")}<ExternalLink size={14} aria-hidden="true" /></a> : null}
    </article>;
  };
  return <div className={styles.announcements}>
    {featured.length ? <section aria-label={t("bulletinFeaturedAnnouncements")}><h3 lang={locale}>{t("bulletinFeaturedAnnouncements")}</h3>{featured.map(row => renderRow(row, true))}</section> : null}
    {regular.length ? <section className={featured.length ? styles.secondary : undefined} aria-label={t("bulletinCommunityNews")}><h3 lang={locale}>{t("bulletinCommunityNews")}</h3>{regular.map(row => renderRow(row, false))}</section> : null}
  </div>;
}
