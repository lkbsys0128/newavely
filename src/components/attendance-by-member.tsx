"use client";

import { usePageChoice } from "@/lib/page-return";
import { MemberName } from "@/components/member-name";
import { ChevronDown, MessageSquare, Search } from "lucide-react";
import { useRef, useState } from "react";
import { ListEmptyState } from "./list-empty-state";
import { expectsAttendance } from "@/lib/member-participation";
import type { AttendanceEvent, Member } from "@/lib/types";
import { attendancePeriodStart, memberAttendanceRates } from "@/lib/member-attendance-rates";
import { AttendanceStatusButton } from "./attendance-member-overview";
import { useLanguage } from "./language-provider";
import css from "./attendance-by-member.module.css";

type Props = {
  members: Member[];
  groups: { id: string; name: string }[];
  initialGroup: string;
  events: AttendanceEvent[];
  today: string;
  pending: Set<string>;
  refreshing: boolean;
  onToggle: (member: Member, event: AttendanceEvent, present: boolean) => void;
  onDetails: (member: Member, event: AttendanceEvent) => void;
};

const titles = ["주일 예배", "순모임"] as const;
const batchSize = 30;

export function AttendanceByMember({ members, groups, initialGroup, events, today, pending, refreshing, onToggle, onDetails }: Props) {
  const { t, locale } = useLanguage();
  const [query, setQuery] = useState("");
  const search = useRef<HTMLInputElement>(null);
  const [group, setGroup] = useState(initialGroup);
  const [weeks, setWeeks] = useState(0);
  const [open, setOpen] = usePageChoice<string>("attendance-open", "");
  const [limit, setLimit] = usePageChoice<number>("attendance-limit", batchSize);
  const [dateLimit, setDateLimit] = usePageChoice<number>("attendance-dateLimit", 12);
  const start = weeks ? attendancePeriodStart(today, weeks) : "";
  const term = query.trim().toLowerCase();
  const available = members.filter(member => !member.attendanceHistoryHidden);
  const canResetGroup = group !== "all" && groups.some(option => option.id === "all");
  const filtered = Boolean(term) || canResetGroup;
  const roster = available.filter(member =>
    (group === "all" || (member.groupId || "unassigned") === group) &&
    [member.displayName, member.groupName].some(value => value.toLowerCase().includes(term)));
  const dates = new Map<string, Map<string, AttendanceEvent>>();
  for (const event of events) {
    if (event.eventDate < start || event.eventDate > today || !titles.some(title => title === event.title)) continue;
    const day = dates.get(event.eventDate) ?? new Map<string, AttendanceEvent>();
    day.set(event.title, event);
    dates.set(event.eventDate, day);
  }
  const days = [...dates.keys()].sort().reverse();
  function resetList() {
    setOpen("");
    setLimit(batchSize);
  }

  function clearFilters() {
    setQuery("");
    if (canResetGroup) setGroup("all");
    resetList();
    search.current?.focus();
  }

  return <section className={css.panel} aria-label={t("atByMember")} lang={locale}>
    <div className={css.filters}>
      <label className={css.search}>
        <Search className="directory-search-icon" size={17} aria-hidden />
        <input ref={search} type="search" aria-label={t("atMemberSearch")} placeholder={t("atMemberSearchHint")}
          value={query} onChange={e => { setQuery(e.target.value); resetList(); }} />
      </label>
      {!roster.length && <ListEmptyState inline={Boolean(term)}
        message={filtered && available.length
          ? (locale === "ko" ? "현재 검색 조건에 맞는 멤버가 없습니다." : "No members match these filters.")
          : t("atRosterEmpty")}
        action={filtered && available.length ? (locale === "ko" ? "검색·필터 초기화" : "Clear search and filters") : undefined}
        onReset={clearFilters} />}
      {groups.length > 1 && <select aria-label={t("atGroupFilter")} value={group}
        onChange={e => { setGroup(e.target.value); resetList(); }}>
        {groups.map(option => <option key={option.id} value={option.id}>{option.id === "all" ? t("atAllGroups") : option.name}</option>)}
      </select>}
      <select aria-label={t("atPeriod")} value={weeks} onChange={e => { setWeeks(Number(e.target.value)); setDateLimit(12); }}>
        <option value={0}>{t("atAllTime")}</option>
        <option value={4}>{t("atRecent4")}</option>
        <option value={12}>{t("atRecent12")}</option>
      </select>
    </div>
    <div className={css.columns}>
      <span>{t("atName")} · {roster.length}</span><span>{t("atWorshipShort")}</span><span>{t("atGroup")}</span>
    </div>
    {roster.slice(0, limit).map(member => {
      const expanded = open === member.id;
      const rates = memberAttendanceRates(member, events, start, today);
      const history = expanded ? new Map(member.attendanceHistory.map(record => [record.eventId, record])) : null;
      return <div key={member.id} className={css.item}>
        <button type="button" className={css.summary} aria-expanded={expanded}
          onClick={() => { setOpen(expanded ? "" : member.id); setDateLimit(12); }}>
          <span className={css.name}>
            <ChevronDown size={16} aria-hidden />
            <span><MemberName inline id={member.id} name={member.displayName} /><small>{member.groupId ? member.groupName : t("atUnassigned")}</small></span>
          </span>
          {rates?.map(rate => <span key={rate.title}>
            <span className={css.sr}>{t(rate.title === "주일 예배" ? "atWorship" : "atGroup")} </span>
            {rate.rate == null ? "–" : <>{rate.rate}%<small>{rate.present}/{rate.total}</small></>}
          </span>)}
        </button>
        {expanded && <div className={css.history}>
          {!days.length && <p>{t("atNoEvents")}</p>}
          {days.slice(0, dateLimit).map(date => {
            const day = dates.get(date)!;
            const dayEvents = titles.map(title => day.get(title));
            const first = dayEvents.find(event => event && history?.get(event.id)?.status === "excused") ?? dayEvents.find(Boolean)!;
            const busy = refreshing || pending.has(member.id);
            const details = date + " · " + t("atOpenOverview");
            return <div key={date} className={css.day}>
              <button type="button" className={css.date} title={details} aria-label={details} aria-haspopup="dialog"
                onClick={() => onDetails(member, first)} disabled={busy}>
                <time dateTime={date}>{date}</time><MessageSquare size={14} aria-hidden />
              </button>
              {dayEvents.map((event, index) => {
                if (!event) return <span key={titles[index]} title={t("atNoEvents")}>–</span>;
                const status = history?.get(event.id)?.status ?? "absent";
                return <AttendanceStatusButton key={event.id} memberName={member.displayName + " " + date}
                  event={event} status={status} expected={expectsAttendance(member, event.eventDate)} className={css.status} canChange pending={busy}
                  onOpenReason={() => onDetails(member, event)}
                  onToggle={() => onToggle(member, event, status !== "present")} />;
              })}
            </div>;
          })}
          {days.length > dateLimit && <button type="button" className={css.more} onClick={() => setDateLimit(n => n + 12)}>{t("atMoreDates")}</button>}
        </div>}
      </div>;
    })}
    {roster.length > limit && <button type="button" className={css.more} onClick={() => setLimit(n => n + batchSize)}>{t("atShowMore")}</button>}
  </section>;
}
