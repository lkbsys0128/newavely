"use client";
import { useLanguage } from "@/components/language-provider";

import { getLastAttendanceDate } from "@/lib/member-last-attendance";
import type { Member } from "@/lib/types";

export function MemberLastAttendance({ member }: { member: Member }) {
  const { t } = useLanguage();
  const date = member.attendanceHistoryHidden ? "" : getLastAttendanceDate(member.attendanceHistory);
  return <p className="member-last-attendance">
    <span>{t("uiLastVisit")}</span>
    <strong>{member.attendanceHistoryHidden ? t("uiHidden") : date ? <time dateTime={date}>{date}</time> : t("uiNever")}</strong>
  </p>;
}
