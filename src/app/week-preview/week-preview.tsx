"use client";

import { useRef, useState } from "react";
import { BookOpen, X } from "lucide-react";
import { BulletinLandscape } from "@/components/bulletin-landscape";
import { BulletinSongList } from "@/components/bulletin-song-list";
import { HomeRecommendation } from "@/components/home-recommendation";
import { DailyPostcard } from "@/components/postcards/daily-postcard";
import { useLanguage } from "@/components/language-provider";
import { TitleHelp } from "@/components/page-help-button";
import { WaveLine } from "@/components/wave-line";
import { homeRecommendation } from "@/lib/home-recommendation";
import { bulletinApplications } from "@/lib/bulletin-week";
import home from "@/components/community-home.module.css";
import styles from "./week-preview.module.css";

// Fixtures only. No member, check-in, bulletin or private-note APIs run here.
const dates = Array.from({ length: 7 }, (_, i) => "2027-01-0" + (3 + i));
const source = { date: dates[0], sharing: true, songs: true, apply: true, reflect: true };
const praise = {
  id: "preview", title: "경배와 찬양", standing: true, person: "", image: "", url: "",
  body: "시간을 뚫고\n하나님의 부르심\n너를 위해 기도해",
};

export function WeekPreview({ initialDay }: { initialDay: number }) {
  const { t, locale } = useLanguage();
  const [day, setDay] = useState(initialDay);
  const [open, setOpen] = useState(false);
  const [applying, setApplying] = useState(false);
  const [answer, setAnswer] = useState("");
  const panel = useRef<HTMLElement>(null);
  const trigger = useRef<HTMLDivElement>(null);
  const item = homeRecommendation(dates[day], source, true);
  const detail = applying ? "apply" : item?.kind;
  const [question] = bulletinApplications({ ...praise, title: "적용하기", body: t("weekSampleQuestion") });

  function activate() {
    setApplying(false);
    setOpen(true);
    requestAnimationFrame(() => {
      panel.current?.focus({ preventScroll: true });
      panel.current?.scrollIntoView({ block: "nearest" });
    });
  }

  function close() {
    setOpen(false);
    trigger.current?.querySelector("button")?.focus();
  }

  return <main className={`main-content ${home.home} ${styles.preview}`} lang={locale}>
    <header>
      <h1>{t("weekPreviewTitle")}<TitleHelp /></h1>
      <p>{t("weekPreviewHint")}</p>
    </header>
    <div className={styles.days} role="group" aria-label={t("weekPreviewDay")}>
      {dates.map((iso, i) => {
        const date = new Date(iso + "T12:00:00Z");
        return <button type="button" key={iso} aria-pressed={i === day}
          aria-label={date.toLocaleDateString(locale, { weekday: "long", timeZone: "UTC" })}
          onClick={() => { setDay(i); setOpen(false); setApplying(false); }}>
          {date.toLocaleDateString(locale, { weekday: "short", timeZone: "UTC" })}
        </button>;
      })}
    </div>
    <DailyPostcard today={dates[day]} />
    <section className={home.edition}>
      <BulletinLandscape />
      <WaveLine />
      <span className={home.editionMeta}><BookOpen size={18} aria-hidden />{t("weekSampleBulletin")}</span>
      <h2>{t("weekSampleTitle")}</h2>
      <small>{t("weekSampleScripture")}</small>
    </section>
    <div ref={trigger} aria-live="polite">
      {item && <HomeRecommendation item={item} onActivate={activate} />}
    </div>
    {detail && open && <section ref={panel} tabIndex={-1} aria-labelledby="week-preview-detail"
      className={styles.detail} onKeyDown={e => { if (e.key === "Escape") close(); }}>
      <div className={styles.detailHeading}>
        <h2 id="week-preview-detail">{t(({
          worship: "mxSelfWorship", prayer: "prayer", songs: "weekSampleSongs",
          word: "bulletinDiscussion", reflect: "bulletinDiscussion", apply: "mxApplyTab",
        } as const)[detail])}</h2>
        <button type="button" aria-label={t("close")} onClick={close}><X size={19} aria-hidden /></button>
      </div>
      {detail === "songs" && <BulletinSongList row={praise} />}
      {detail === "worship" && <p>{t("weekPreviewAttendance")}</p>}
      {detail === "prayer" && <p>{t("weekPreviewPrayer")}</p>}
      {(detail === "word" || detail === "reflect") && <>
        <p>{t(detail === "word" ? "weekSampleWord" : "weekSampleReflect")}</p>
        <button className={styles.apply} type="button" onClick={() => { setApplying(true); panel.current?.focus({ preventScroll: true }); }}>{t("bulletinWeekAction")}</button>
      </>}
      {detail === "apply" && <>
        <p>{t("bulletinWeekPrompt")}</p>
        <label htmlFor="sample-response">{question?.question}</label>
        <textarea id="sample-response" value={answer} onChange={e => setAnswer(e.target.value)}
          placeholder={t("mxAnswer")} rows={3} autoComplete="off" aria-describedby="week-sample-privacy" />
        <small id="week-sample-privacy">{t("weekSamplePrivacy")}</small>
      </>}
    </section>}
  </main>;
}
