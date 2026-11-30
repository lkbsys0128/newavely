"use client";

import Link from "next/link";
import { useId, useState } from "react";
import type { AttendanceEvent, Member } from "@/lib/types";
import { attendancePeriodStart, memberAttendanceRates, type MemberAttendanceRate } from "@/lib/member-attendance-rates";
import { seattleDate } from "@/lib/prayer-meetings";

function RateCell({ rate }: { rate: MemberAttendanceRate }) {
  return <td>
    <div className="member-rate-value"><strong>{rate.rate === null ? "—" : `${rate.rate}%`}</strong></div>
    {rate.rate !== null ? <meter min={0} max={100} value={rate.rate} aria-label={`${rate.title} 출석률`} /> : null}
    <span>{rate.total ? `${rate.present} / ${rate.total}회` : "행사 없음"}</span>
    {rate.unconfirmed || rate.excused ? <small>미확인 {rate.unconfirmed}<br />사유 {rate.excused}</small> : null}
  </td>;
}

export function MemberAttendanceRates({ members, events, groupView = false }: { members: Member[]; events: AttendanceEvent[]; groupView?: boolean }) {
  const id = useId();
  const [today] = useState(seattleDate);
  const [period, setPeriod] = useState("12");
  const [start, setStart] = useState(attendancePeriodStart(today, 12));
  const [end, setEnd] = useState(today);
  const visible = members.filter((member) => !member.attendanceHistoryHidden);
  if (!visible.length) return null;
  const invalid = !end || (period !== "all" && !start) || start > end;
  return <section className="member-attendance-rates" aria-labelledby={id}>
    <div className="member-rate-heading"><h2 id={id}>{groupView ? "멤버별 출석률" : "개인 출석률"}</h2>
      <label className="member-rate-period"><select aria-label="조회 기간" value={period} onChange={(event) => {
        const value = event.target.value; setPeriod(value);
        if (value !== "custom") { setStart(value === "all" ? "" : attendancePeriodStart(today, Number(value))); setEnd(today); }
      }}><option value="4">최근 4주</option><option value="12">최근 12주</option><option value="all">전체 기간</option><option value="custom">기간 선택</option></select></label>
    </div>
    <div className="member-rate-filters">
      {period === "custom" ? <><label>시작일<input type="date" value={start} max={end || today} onChange={(event) => setStart(event.target.value)} /></label>
        <label>종료일<input type="date" value={end} min={start} max={today} onChange={(event) => setEnd(event.target.value)} /></label></> : null}
    </div>
    <p className="member-rate-date">{start || "전체"} ~ {end}</p>
    {invalid ? <p role="alert">조회 기간을 확인해주세요.</p> : <div className="member-rate-table-wrap"><table className="member-rate-table">
      <thead><tr><th scope="col">멤버</th><th scope="col">예배</th><th scope="col">순모임</th></tr></thead>
      <tbody>{visible.map((member) => {
        const rates = memberAttendanceRates(member, events, start, end > today ? today : end)!;
        return <tr key={member.id}><th scope="row">{groupView ? <Link href={`/members/${member.id}`}>{member.displayName}</Link> : member.displayName}</th>
          {rates.map((rate) => <RateCell key={rate.title} rate={rate} />)}</tr>;
      })}</tbody></table></div>}
    <p className="member-rate-footnote">출석 / 전체 행사 · 미확인·사유 포함</p>
  </section>;
}
