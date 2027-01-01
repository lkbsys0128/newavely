import { FadeImage } from "./fade-image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { announcementHash } from "@/lib/bulletin-tabs";
import { formatClockTime } from "@/lib/clock-time";
import type { HomeAnnouncement } from "@/lib/community-home";
import { useLanguage } from "@/components/language-provider";
import css from "./weekly-wave.module.css";

export function WeeklyWave({ day, items, bulletinHref }: {
  day: string; items: HomeAnnouncement[]; bulletinHref: string;
}) {
  const { locale, t } = useLanguage();
  const ko = locale === "ko";
  const date = new Intl.DateTimeFormat(ko ? "ko-KR" : "en-US", { timeZone: "UTC", month: "short", day: "numeric" });
  const short = (day: string) => date.format(new Date(day + "T12:00:00Z"));
  function byline(item: HomeAnnouncement) {
    if (item.deadline) return <time dateTime={item.deadline}>{item.status === "today" ? t("bulletinDueToday")
      : t("communityHomeDue").replace("{date}", short(item.deadline))}</time>;
    if (item.eventDate) return <time dateTime={item.eventDate}>{short(item.eventDate)}
      {item.time && <> · <span style={{ whiteSpace: "nowrap" }}>{formatClockTime(item.time, locale)}</span></>}</time>;
    return t("bulletinPriorityImportant");
  }
  return <section className={css.wave} aria-label={t("communityHomeAnnouncements")}>
    <div className={css.masthead}>
      <h2 lang="en">The Weekly <em>Wave</em></h2>
      <Link href={bulletinHref + "#news"} prefetch={false}>
        {ko ? "광고 전체" : "All news"}<ArrowRight size={15} aria-hidden />
      </Link>
    </div>
    <div className={css.stories}>
      {items.map((item, i) => {
        const theme = item.theme === "notice" ? "sky" : item.theme;
        return <Link className={i ? css.brief : css.lead} key={item.id} prefetch={false}
          href={bulletinHref + announcementHash(day, { id: item.id, title: item.title.ko })}>
          <span className={css.art} data-print={theme} aria-hidden="true">
            <FadeImage loading={i ? "lazy" : "eager"} src={`/newave/slides/print/${theme}.webp`} width={960} height={540} unoptimized alt="" />
          </span>
          <span className={css.text}>
            <span className={css.byline}>{byline(item)}</span>
            <strong>{item.title[locale]}</strong>
          </span>
          {!i && <ArrowUpRight className={css.arrow} size={23} aria-hidden />}
        </Link>;
      })}
    </div>
  </section>;
}
