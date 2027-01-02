"use client";

import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { useState } from "react";
import { BookOpen, ChevronDown, ChevronRight, HandHeart, HeartHandshake, Mail, Megaphone, Phone } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { WaveLine } from "@/components/wave-line";
import type { CareLists } from "@/lib/pastoral-overview";
import type { overviewData } from "./overview-data";
import css from "./pastoral.module.css";

type Overview = Awaited<ReturnType<typeof overviewData>>;
const previewSize = 3;
const filters = [
  ["care", "pastoralCareList", "pastoralCareHint"],
  ["absent", "pastoralAbsent", "pastoralAbsentHint"],
] as const;

function MemberCare({ lists }: { lists: CareLists }) {
  const { t, locale } = useLanguage();
  const [view, setView] = useState<keyof CareLists>(() => filters.find(([key]) => lists[key].length)?.[0] ?? "care");
  const [expanded, setExpanded] = useState(false);
  const people = lists[view];
  const dateFormat = new Intl.DateTimeFormat(locale, { month: "numeric", day: "numeric", timeZone: "UTC" });
  return <div>
    <div className={css.filters} role="group" aria-label={t("pastoralOverview")}>
      {filters.map(([key, label]) => <button key={key} type="button" aria-pressed={key === view}
        onClick={() => { setView(key); setExpanded(false); }}>
        <strong>{lists[key].length}</strong>{t(label)}
      </button>)}
    </div>
    <p className={css.hint} role="status">{t(filters.find(([key]) => key === view)![2])}</p>
    {people.length ? <ul className={css.list}>
      {people.slice(0, expanded ? undefined : previewSize).map(person => <li key={person.id}>
        <Link prefetch={false} href={`/members/${person.id}`} className={css.row}>
          <span className={css.person}><strong><MemberName inline id={person.id} name={person.name} /></strong><small>{person.group || t("atUnassigned")}</small></span>
          {person.dates.length > 0 && <small className={css.dates}>
            {person.dates.map((date, index) => <span key={date}>{index > 0 && " · "}<time dateTime={date}>{dateFormat.format(new Date(date))}</time></span>)}
          </small>}
          <ChevronRight size={16} aria-hidden />
        </Link>
      </li>)}
    </ul> : <p className={css.empty}>{t("pastoralNoMembers")}</p>}
    {people.length > previewSize && <button type="button" aria-expanded={expanded} className={css.more}
      onClick={() => setExpanded(!expanded)}>
      {t(expanded ? "pastoralLess" : "atShowMore")}<ChevronDown size={16} aria-hidden />
    </button>}
  </div>;
}

function PrayerTrend({ week }: { week: NonNullable<Overview["week"]> }) {
  const { t, locale } = useLanguage();
  const maximum = Math.max(1, ...week.days.map(day => day.count));
  const spokenDate = new Intl.DateTimeFormat(locale, { dateStyle: "full", timeZone: "UTC" });
  const dateFormat = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "UTC" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "short", timeZone: "UTC" });
  return <>
    <div className={css.total}><span>{t("pastoralPrayerTeamPermission")} · {t("pastoralLastWeek")}</span><strong>{week.total}{week.capped && "+"}</strong></div>
    <ol className={css.trend} aria-label={t("pastoralLastWeek")}>
      {week.days.map(({ date, count }, index) => {
        const day = new Date(date);
        const requests = t(count === 1 ? "pastoralOneRequest" : "pastoralRequests").replace("{count}", String(count));
        return <li key={date} aria-current={index === 6 ? "date" : undefined}>
          <span className="visually-hidden">{spokenDate.format(day)}, {requests}</span>
          <strong aria-hidden="true">{count}</strong>
          <span aria-hidden className={css.track} title={dateFormat.format(day)}><i style={{ height: `${count * 100 / maximum}%` }} /></span>
          <time dateTime={date} aria-hidden="true">{index === 6 ? t("pastoralToday") : weekday.format(day)}</time>
        </li>;
      })}
    </ol>
    {week.capped && <p className={css.hint}>{t("pastoralRecentOnly")}</p>}
  </>;
}

export function PastoralOverview({ day, adsHref, sermons, mail, data }: {
  day: string; adsHref: string; sermons: boolean; mail: boolean; data: Overview;
}) {
  const { t, locale } = useLanguage();
  const { approved, contacts, lists, week } = data;
  const date = new Intl.DateTimeFormat(locale, { month: "long", day: "numeric", timeZone: "UTC" });
  const showPrayer = week !== undefined || mail;
  const showMembers = lists !== undefined || contacts !== undefined;
  return <main className="main-content" lang={locale}>
    <div className={css.page}>
      <header className={css.heading}>
        <h1>{t("pastoralTitle")}<TitleHelp /></h1>
        <WaveLine />
      </header>
      <section aria-labelledby="pastoral-sunday">
        <h2 id="pastoral-sunday" className={css.sunday}>
          {t("pastoralSunday")}<time dateTime={day}>{date.format(new Date(day))}</time>
        </h2>
        <div className={css.shortcuts}>
          <Link className={css.row} prefetch={false} href={adsHref}>
            <Megaphone size={20} aria-hidden /><strong>{t("adsWorkspace")}</strong>
            <small className={approved ? css.approved : undefined}>{t(approved === null ? "pastoralUnavailable" : approved ? "adsApproved" : "adsPending")}</small>
            <ChevronRight size={16} aria-hidden />
          </Link>
          {sermons && <Link className={css.row} prefetch={false} href="/sermons">
            <BookOpen size={20} aria-hidden /><strong>{t("pastoralSermons")}</strong><ChevronRight size={16} aria-hidden />
          </Link>}
        </div>
      </section>

      <div className={css.columns}>
        {showMembers && <section>
          <h2><HeartHandshake size={21} aria-hidden />{t("pastoralOverview")}</h2>
          {contacts !== undefined && <Link className={css.row} prefetch={false} href="/pastoral/care">
            <Phone size={17} aria-hidden /><strong>{t("pastoralAssigned")}</strong>
            <small>{contacts ? <>
              <span>{t("pastoralAssignedTotal").replace("{count}", String(contacts.total))}</span>{" · "}
              <span>{t("pastoralAssignedNeeded").replace("{count}", String(contacts.needed))}</span>
            </> : t("pastoralUnavailable")}</small>
            <ChevronRight size={16} aria-hidden />
          </Link>}
          {lists === null ? <p className={css.hint} role="alert">{t("pastoralUnavailable")}</p>
            : lists && <MemberCare lists={lists} />}
        </section>}
        {showPrayer && <section>
          <h2><HandHeart size={21} aria-hidden />{t("pastoralPrayerHeading")}</h2>
          {week !== undefined && <>
            {week ? <PrayerTrend week={week} /> : <p className={css.hint} role="alert">{t("pastoralPrayerInboxFailed")}</p>}
            <Link className={css.row} prefetch={false} href="/prayer-request#prayer-team-inbox">
              <strong>{t("pastoralInboxLink")}</strong><ChevronRight size={16} aria-hidden />
            </Link>
          </>}
          {mail && <>
            <a className={css.row} href="https://mail.google.com/" target="_blank" rel="noreferrer">
              <Mail size={18} aria-hidden /><strong>{t("pastoralInbox")}</strong><ChevronRight size={16} aria-hidden />
            </a>
            <p className={css.hint}>{t("pastoralPrivateMail")}</p>
          </>}
        </section>}
      </div>
    </div>
  </main>;
}
