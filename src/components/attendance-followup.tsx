"use client";

import { MemberName } from "@/components/member-name";
import { useMemo, useState } from "react";
import { expectsAttendance } from "@/lib/member-participation";
import { attendanceReasonCategories, buildAttendanceFollowup, completedAttendanceRange, makeAttendanceFollowupUnits, type AttendanceFollowupDetails, type AttendanceReasonFilter } from "@/lib/attendance-followup";
import type { AttendanceEvent, Group, Member } from "@/lib/types";
import type { MessageKey } from "@/lib/i18n";
import { attendanceEventLabel, reasonLabels } from "./attendance-member-overview";
import { useLanguage } from "@/components/language-provider";
import css from "./attendance-overview.module.css";

const views = {
  low: "atLow", streak: "atStreak", excused: "atExcused", absent: "atAbsent", all: "atAll",
} satisfies Record<string, MessageKey>;
const shortcuts = [
  { view: "low", label: "atLowShortcut" },
  { view: "streak", label: "atStreak" },
  { view: "excused", label: "atExcused" },
] as const;
const categories = [...attendanceReasonCategories, "unclassified"] as const;
const pageSize = 6;

export function AttendanceFollowup({ members, events, groups, today, onOpenMember, allowUnassigned, showReasonNotes }: {
  members: Member[];
  events: AttendanceEvent[];
  groups: Group[];
  today: string;
  onOpenMember: (id: string, details: AttendanceFollowupDetails) => void;
  allowUnassigned: boolean;
  showReasonNotes: boolean;
}) {
  const { t, locale } = useLanguage();
  const [period, setPeriod] = useState(4);
  const [eventType, setEventType] = useState("all");
  const [group, setGroup] = useState("all");
  const [view, setView] = useState<keyof typeof views>("low");
  const [category, setCategory] = useState<AttendanceReasonFilter | "all">("all");
  const [streakMinimum, setStreakMinimum] = useState(3);
  const [limit, setLimit] = useState(pageSize);
  const { start, end } = completedAttendanceRange(today, period);
  const units = useMemo(() => makeAttendanceFollowupUnits(events.filter(({ eventDate, title }) =>
    eventDate >= start && eventDate <= end && (title === "주일 예배" || title === "순모임") &&
    (eventType === "all" || eventType === title))),
  [events, start, end, eventType]);
  const rows = useMemo(() => buildAttendanceFollowup(members.filter((member) =>
    expectsAttendance(member, today) && (group === "all" || (group === "unassigned" ? !member.groupId : member.groupId === group))), units), [members, group, units, today]);
  const categoryCounts = new Map<AttendanceReasonFilter, number>();
  for (const { excuses } of rows) {
    for (const excuse of excuses) categoryCounts.set(excuse.category, (categoryCounts.get(excuse.category) ?? 0) + 1);
  }
  const visible = rows.filter((row) => {
    if (row.rate === null) return false;
    if (view === "low") return row.total >= 2 && row.present * 2 < row.total;
    if (view === "absent") return row.absent > 0;
    if (view === "streak") return row.streak >= streakMinimum;
    if (view === "excused") return row.excuses.some((excuse) => !showReasonNotes || category === "all" || excuse.category === category);
    return true;
  }).sort((a, b) => (view === "streak" ? b.streak - a.streak : 0) ||
    (a.rate ?? 0) - (b.rate ?? 0) || a.member.displayName.localeCompare(b.member.displayName));
  const activeGroup = group === "all" ? t("atAllGroups") : group === "unassigned" ? t("atUnassigned")
    : groups.find(({ id }) => id === group)?.name ?? t("atAllGroups");
  function chooseView(next: keyof typeof views) {
    setView(next);
    setLimit(pageSize);
  }
  return <section className={css.followup} aria-label={t("atFollowup")} lang={locale}>
    <div className={css.sectionHeading}>
      <div><h2>{t("atFollowup")}</h2><p className={css.muted}><time dateTime={start}>{start}</time> – <time dateTime={end}>{end}</time> · {t("atThroughYesterday")}</p></div>
      <span>{visible.length} {t("atMemberCount")}</span>
    </div>
    <div className={css.followupShortcuts} role="group" aria-label={t("atFilter")}>
      {shortcuts.map(({ view: option, label }) => <button key={option} type="button" aria-pressed={view === option}
        onClick={() => chooseView(option)}>{t(label)}</button>)}
    </div>
    <details className={css.followupOptions}>
      <summary>{t("atFilterOptions")} <span>
        {t(period === 4 ? "atRecent4" : "atRecent12")} · {eventType === "all" ? t("atAllEvents") : attendanceEventLabel(eventType, t)} · {activeGroup}{showReasonNotes && view === "excused" && category !== "all" && ` · ${t(reasonLabels[category])}`}
      </span></summary>
      <div className={`attendance-stats-toolbar ${css.filters}`}>
      <label>{t("atFilter")}
        <select value={view} onChange={(event) => chooseView(event.target.value as keyof typeof views)}>
          {Object.entries(views).map(([key, label]) => <option key={key} value={key}>{t(label)}</option>)}
        </select>
      </label>
      <label>{t("atPeriod")}
        <select value={period} onChange={(event) => { setPeriod(Number(event.target.value)); setLimit(pageSize); }}>
          <option value={4}>{t("atRecent4")}</option><option value={12}>{t("atRecent12")}</option>
        </select>
      </label>
      <label>{t("atEvent")}
        <select value={eventType} onChange={(event) => { setEventType(event.target.value); setLimit(pageSize); }}>
          <option value="all">{t("atAll")}</option><option value="주일 예배">{t("atWorship")}</option><option value="순모임">{t("atGroup")}</option>
        </select>
      </label>
      {(groups.length > 1 || allowUnassigned) && <label>{t("atGroupFilter")}
        <select value={group} onChange={(event) => { setGroup(event.target.value); setLimit(pageSize); }}>
          <option value="all">{t("atAll")}</option>
          {groups.map(({ id, name }) => <option value={id} key={id}>{name}</option>)}
          {allowUnassigned && <option value="unassigned">{t("atUnassigned")}</option>}
        </select>
      </label>}
      {view === "streak" && <label>{t("atStreak")}
        <select value={streakMinimum} onChange={(event) => { setStreakMinimum(Number(event.target.value)); setLimit(pageSize); }}>
          {[2, 3, 4, 5].map((n) => <option key={n} value={n}>{n} {t("atCount")}</option>)}
        </select>
      </label>}
      </div>
    </details>
    {showReasonNotes && view === "excused" && <div className={css.reasonChips} role="group" aria-label={t("atReasonType")}>
      <button type="button" aria-pressed={view === "excused" && category === "all"} onClick={() => {
        setView("excused"); setCategory("all"); setLimit(pageSize);
      }}>{t("atAllReasons")}</button>
      {categories.map((key) => <button type="button" key={key} aria-pressed={view === "excused" && key === category}
        onClick={() => { setView("excused"); setCategory(key); setLimit(pageSize); }}>
        {t(reasonLabels[key])} <span>{categoryCounts.get(key) ?? 0}</span>
      </button>)}
    </div>}
    {visible.length ? <ul className={css.followupList}>
      {visible.slice(0, limit).map(({ member, rate, present, total, absent, streak, excuses }) => {
        const reasons = !showReasonNotes ? [] : view === "excused" && category !== "all"
          ? excuses.filter((reason) => reason.category === category) : excuses;
        const latest = reasons[0];
        return <li key={member.id}>
          <button type="button" onClick={() => onOpenMember(member.id, { weeks: period, start, end, eventType, reasons })} aria-haspopup="dialog">
            <span><strong><MemberName inline id={member.id} name={member.displayName} /></strong> <small>{member.groupName}</small></span>
            <span className={css.followupRate}>{present}/{total} {t("atCount")} <small>{rate}%</small></span>
          </button>
          <div className={css.followupFacts}>
            <span>{t("atMissedCount")} {absent} {t("atCount")}</span><span>{t("atReasonCount")} {excuses.length} {t("atCount")}</span>
            {streak > 1 && <span>{t("atStreak")} {streak} {t("atCount")}</span>}
          </div>
          {latest && <p className={css.reasonExcerpt}>
            <span>{latest.date} · {attendanceEventLabel(latest.title, t)} · {t(reasonLabels[latest.category])}</span>
            <span>{latest.text || t("atNoReason")}</span>
          </p>}
        </li>;
      })}
    </ul> : <p className={css.muted} role="status">{t("atNoMatches")}</p>}
    {visible.length > limit && <button type="button" className="secondary-button" onClick={() => setLimit(limit + pageSize)}>{t("atShowMore")}</button>}
  </section>;
}
