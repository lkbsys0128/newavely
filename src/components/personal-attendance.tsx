"use client";

import { usePageDisclosure } from "@/lib/page-return";
import { useId, useState } from "react";
import { Check, X, Clock3, Minus } from "lucide-react";
import { useLanguage } from "./language-provider";
import { attendancePeriodStart, memberAttendanceRates } from "@/lib/member-attendance-rates";
import { personalAttendanceDays } from "@/lib/personal-attendance";
import { seattleDate } from "@/lib/prayer-meetings";
import type { AttendanceEvent, Member } from "@/lib/types";

const statuses = { "not-expected": { icon: Minus, label: "participationNotExpected" }, present: { icon: Check, label: "profilePresent" }, absent: { icon: X, label: "profileAbsent" }, excused: { icon: Clock3, label: "profileExcused" } } as const;

export function PersonalAttendance({ member, events }: { member: Member; events: AttendanceEvent[] }) {
  const { t, locale } = useLanguage();
  const id = useId();
  const [today] = useState(seattleDate);
  const [period, setPeriod] = useState("12");
  const [start, setStart] = useState(attendancePeriodStart(today, 12));
  const [end, setEnd] = useState(today);
  const [selected, setSelected] = useState("");
  const [expanded, setExpanded] = usePageDisclosure("attendance", false);
  if (member.attendanceHistoryHidden) return null;
  const invalid = !end || (period !== "all" && !start) || start > end || end > today;
  const days = invalid ? [] : personalAttendanceDays(member, events, start, end);
  const detail = days.find((day) => day.key === selected);
  const rates = invalid ? [] : memberAttendanceRates(member, events, start, end) ?? [];
  const timelines = [...new Set(["주일 예배", "순모임", ...days.map((day) => day.title)])].map((title) => ({ title, days: days.filter((day) => day.title === title) })).filter((timeline) => timeline.days.length);
  const title = (value: string) => value === "주일 예배" ? t("profileWorship") : value === "순모임" ? t("profileGroup") : value;
  return <section className="personal-attendance" aria-labelledby={id} lang={locale}>
    <div className="personal-attendance-heading"><h2 id={id}>{t("profileAttendance")}</h2>
      <select aria-label={t("profilePeriod")} value={period} onChange={(event) => {
        const value = event.target.value; setPeriod(value); setSelected(""); setExpanded(false);
        if (value !== "custom") { setStart(value === "all" ? "" : attendancePeriodStart(today, Number(value))); setEnd(today); }
      }}><option value="4">{t("profileFourWeeks")}</option><option value="12">{t("profileTwelveWeeks")}</option><option value="all">{t("profileAll")}</option><option value="custom">{t("profileCustom")}</option></select>
    </div>
    {period === "custom" ? <div className="member-rate-filters"><label>{t("profileStart")}<input type="date" value={start} max={end || today} onChange={(e) => setStart(e.target.value)} /></label><label>{t("profileEnd")}<input type="date" value={end} min={start} max={today} onChange={(e) => setEnd(e.target.value)} /></label></div> : null}
    <p className="meta">{start || t("profileAll")} ~ {end}</p>
    {invalid ? <p role="alert">{t("profileInvalidPeriod")}</p> : <>
      <div className="personal-attendance-summary">{rates.map((rate) => <div key={rate.title}><h3>{title(rate.title)}</h3><strong>{rate.rate === null ? "—" : `${rate.rate}%`}</strong><span>{rate.present} / {rate.total}</span>{rate.rate !== null ? <meter min={0} max={100} value={rate.rate} aria-label={title(rate.title)} /> : null}</div>)}</div>
      <p className="meta">{t("profileRateNote")}</p>
      <h3>{t("profileRecent")}</h3><p className="meta">{t("profileRecordHint")}</p>
      <div className="attendance-legend">{Object.entries(statuses).map(([status, { icon: Icon, label }]) => <span key={status} className={`attendance-symbol ${status}`}><Icon size={16} aria-hidden="true" />{t(label)}</span>)}</div>
      {!days.length ? <p>{t("profileNoEvents")}</p> : null}
      {timelines.map((timeline) => <div className="attendance-timeline" key={timeline.title}><h4>{title(timeline.title)}</h4><div className="attendance-days">{timeline.days.slice(0, expanded ? undefined : 12).map((day) => {
        const { icon: Icon, label } = statuses[day.status];
        return <button type="button" key={day.key} className={`attendance-day attendance-symbol ${day.status}`} aria-pressed={selected === day.key} aria-label={`${day.date} · ${title(day.title)} · ${t(label)}`} onClick={() => setSelected(selected === day.key ? "" : day.key)}><Icon size={20} aria-hidden="true" /><time dateTime={day.date}>{day.date.slice(5).replace("-", "/")}</time></button>;
      })}</div></div>)}
      {detail ? <div className="attendance-record-detail" aria-live="polite"><strong>{detail.date} · {title(detail.title)} · {t(statuses[detail.status].label)}</strong>{detail.records.map((record) => <div key={`${record.eventId}:${record.status}`}>{record.note ? <p>{record.note}</p> : null}{record.excuseStartDate || record.excuseEndDate ? <p>{record.excuseStartDate || "—"} ~ {record.excuseEndDate || "—"}</p> : null}</div>)}</div> : null}
      {timelines.some((timeline) => timeline.days.length > 12) ? <button type="button" className="secondary-button" aria-expanded={expanded} onClick={() => setExpanded(!expanded)}>{t(expanded ? "profileLess" : "profileMore")}</button> : null}
    </>}
  </section>;
}
