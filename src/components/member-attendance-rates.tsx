"use client";

import { MemberName } from "@/components/member-name";
import { useLanguage } from "./language-provider";
import Link from "next/link";
import { useId, useState } from "react";
import type { AttendanceEvent, Member } from "@/lib/types";
import { attendancePeriodStart, memberAttendanceRates, type MemberAttendanceRate } from "@/lib/member-attendance-rates";
import { seattleDate } from "@/lib/prayer-meetings";

function RateCell({ rate }: { rate: MemberAttendanceRate }) {
  const { t } = useLanguage();
  const title = t(rate.title === "주일 예배" ? "atWorshipShort" : "atGroup");
  return <td>
    <div className="member-rate-value"><strong>{rate.rate === null ? "—" : `${rate.rate}%`}</strong></div>
    {rate.rate !== null ? <meter min={0} max={100} value={rate.rate} aria-label={`${title} · ${t("rateLabel")}`} /> : null}
    <span>{rate.total ? `${rate.present} / ${rate.total}` : t("groupNoMeeting")}</span>
    {rate.absent || rate.excused ? <small>{t("profileAbsent")} {rate.absent}<br />{t("profileExcused")} {rate.excused}</small> : null}
  </td>;
}

export function MemberAttendanceRates({ members, events, groupView = false }: { members: Member[]; events: AttendanceEvent[]; groupView?: boolean }) {
  const { t, locale } = useLanguage();
  const id = useId();
  const [today] = useState(seattleDate);
  const [period, setPeriod] = useState("12");
  const [start, setStart] = useState(attendancePeriodStart(today, 12));
  const [end, setEnd] = useState(today);
  const visible = members.filter((member) => !member.attendanceHistoryHidden);
  if (!visible.length) return null;
  const invalid = !end || (period !== "all" && !start) || start > end;
  return <section lang={locale} className="member-attendance-rates" aria-labelledby={id}>
    <div className="member-rate-heading"><h2 id={id}>{t(groupView ? "groupRateDetail" : "ratePersonal")}</h2>
      <label className="member-rate-period"><select aria-label={t("profilePeriod")} value={period} onChange={(event) => {
        const value = event.target.value; setPeriod(value);
        if (value !== "custom") { setStart(value === "all" ? "" : attendancePeriodStart(today, Number(value))); setEnd(today); }
      }}><option value="4">{t("profileFourWeeks")}</option><option value="12">{t("profileTwelveWeeks")}</option><option value="all">{t("profileAll")}</option><option value="custom">{t("profileCustom")}</option></select></label>
    </div>
    <div className="member-rate-filters">
      {period === "custom" ? <><label>{t("profileStart")}<input type="date" value={start} max={end || today} onChange={(event) => setStart(event.target.value)} /></label>
        <label>{t("profileEnd")}<input type="date" value={end} min={start} max={today} onChange={(event) => setEnd(event.target.value)} /></label></> : null}
    </div>
    <p className="member-rate-date">{start || t("atAll")} ~ {end}</p>
    <p className="p2-rate-method">{locale === "ko" ? "예배와 순모임 출석률을 각각 계산합니다." : "Worship and group attendance rates are calculated separately."}</p>
    {invalid ? <p role="alert">{t("profileInvalidPeriod")}</p> : <div className="member-rate-table-wrap"><table className="member-rate-table">
      <thead><tr><th scope="col">{t("rateMember")}</th><th scope="col">{t("atWorshipShort")}</th><th scope="col">{t("atGroup")}</th></tr></thead>
      <tbody>{visible.map((member) => {
        const rates = memberAttendanceRates(member, events, start, end > today ? today : end)!;
        return <tr key={member.id}><th scope="row">{groupView ? <Link href={`/members/${member.id}`}><MemberName inline id={member.id} name={member.displayName} /></Link> : <MemberName id={member.id} name={member.displayName} />}</th>
          {rates.map((rate) => <RateCell key={rate.title} rate={rate} />)}</tr>;
      })}</tbody></table></div>}
    <p className="member-rate-footnote">{t("rateFootnote")}</p>
  </section>;
}
