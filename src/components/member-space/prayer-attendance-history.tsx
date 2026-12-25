"use client";

import { useState } from "react";
import { Check } from "lucide-react";
import type { Actor } from "@/lib/member-space";
import { useLanguage } from "../language-provider";
import { PrivateBoundary, Status, usePrivate } from "./common";
import { PrayerAttendance } from "./prayer-attendance";

type Props = { actor: Actor };
type HistoryProps = Props & { target: string };

export function PrayerAttendanceTab({ actor }: Props) {
  return <PrivateBoundary key={actor.account + actor.member} actor={actor}>
    <MeetingPicker actor={actor} />
  </PrivateBoundary>;
}

function MeetingPicker({ actor }: Props) {
  const { t, locale } = useLanguage();
  const dates = usePrivate<{ date: string; prayer: string }[]>(actor, "prayer_attendance_dates", { target: null });
  const [selected, select] = useState("");
  if (!dates.data) return <Status {...dates} />;
  if (!dates.data.length) return <p>{t("mxNoRecords")}</p>;
  const current = dates.data.find(item => item.prayer === selected) ?? dates.data[0];
  return <section className="mx mx-prayer-records" lang={locale}>
    <label className="mx-prayer-attendance-search">
      {t("mxPrayerMeetingDate")}
      <select value={current.prayer} onChange={event => select(event.target.value)}>
        {dates.data.map(item => <option key={item.prayer} value={item.prayer}>{item.date}</option>)}
      </select>
    </label>
    <PrayerAttendance key={current.prayer} actor={actor} prayer={current.prayer} inline dateSelected />
  </section>;
}

export function MemberPrayerHistory({ actor, target }: HistoryProps) {
  const { t, locale } = useLanguage();
  const [open, setOpen] = useState(false);
  return <details className="mx mx-prayer-records" lang={locale} onToggle={event => setOpen(event.currentTarget.open)}>
    <summary>{t("mxPrayerAttendance")}</summary>
    {open && <PrivateBoundary key={actor.account + actor.member} actor={actor}>
      <VisitDates actor={actor} target={target} />
    </PrivateBoundary>}
  </details>;
}

function VisitDates({ actor, target }: HistoryProps) {
  const { t } = useLanguage();
  const dates = usePrivate<{ date: string; selfReported: boolean }[]>(actor, "prayer_attendance_dates", { target });
  if (!dates.data) return <Status {...dates} />;
  if (!dates.data.length) return <p>{t("mxNoRecords")}</p>;
  return <ul>{dates.data.map(visit => (
    <li key={visit.date}>
      <Check size={16} aria-hidden />
      <time dateTime={visit.date}>{visit.date}</time>
      {visit.selfReported && <small>{t("mxPrayerSelfRecorded")}</small>}
    </li>
  ))}</ul>;
}
