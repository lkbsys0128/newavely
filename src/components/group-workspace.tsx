"use client";

import { MemberName } from "@/components/member-name";
import Link from "next/link";
import { useMemo, useState, type ReactNode } from "react";
import { CalendarCheck, Check, ChevronRight, Clock3, HeartHandshake, X, Minus } from "lucide-react";
import type { GroupPageStats } from "@/lib/app-page-data";
import { participationKindAt, participationLabels } from "@/lib/member-participation";
import { groupOverview, type Mark } from "@/lib/group-overview";
import { isAttendanceVisibleGroup } from "@/lib/group-filters";
import { attendancePeriodStart } from "@/lib/member-attendance-rates";
import { seattleDate } from "@/lib/prayer-meetings";
import type { AttendanceEvent, Group, Member } from "@/lib/types";
import { useLanguage } from "./language-provider";
import { MemberAttendanceRates } from "./member-attendance-rates";
import { MemberAvatar } from "./member-avatar";
import { PageView, PageViews } from "./page-views";
import styles from "./group-workspace.module.css";

type Summary = ReturnType<typeof groupOverview>;
type Props = {
  groups: Group[];
  members: Member[];
  events: AttendanceEvent[];
  totals?: GroupPageStats;
  counts: Map<string, number>;
  selected: Group;
  select: (id: string) => void;
  unassigned?: () => void;
  startInGroup: boolean;
  canCheck: boolean;
  picker: ReactNode;
  weeks: number;
  setWeeks: (weeks: number) => void;
  onMemberNavigate: (href: string) => void;
};

function Leaders({ summary, inline }: { summary: Summary; inline?: boolean }) {
  const { t } = useLanguage();
  const { group, rows } = summary;
  const deputies = rows.filter(({ member }) => member.role === "assistant" && member.id !== group.leaderMemberId);
  return <span className={styles.leaders}>
    <span>{t("groupTabsLeader")} <b>{group.leaderMemberId ? <MemberName inline={inline} id={group.leaderMemberId} name={group.leaderName} /> : t("groupNoLeader")}</b></span>
    {deputies.length > 0 && <span>{t("roleAssistant")} <b>{deputies.map(({member}, i) => <span key={member.id}>{i > 0 && ", "}<MemberName inline={inline} id={member.id} name={member.displayName} /></span>)}</b></span>}
  </span>;
}

function Rate({ label, rate }: { label: string; rate: number | null }) {
  const { t } = useLanguage();
  return <span className={styles.rate}>
    <span>{label}</span>
    <span className={styles.track} aria-hidden><span style={{ width: (rate ?? 0) + "%" }} /></span>
    {rate === null ? <span aria-label={t("groupNoMeeting")}>–</span> : <strong>{rate}%</strong>}
  </span>;
}

export function GroupWorkspace({ groups, members, events, totals, counts, selected, select, unassigned, startInGroup, canCheck, picker, weeks, setWeeks, onMemberNavigate }: Props) {
  const { t, locale } = useLanguage();
  const [today] = useState(seattleDate);
  const summaries = useMemo(() => groups.map(group => groupOverview(group, members, events, today, weeks)),
    [groups, members, events, today, weeks]);
  const detail = useMemo(() => groupOverview(selected, members, events, today, 4), [selected, members, events, today]);
  const total = totals?.activeMembers ?? members.length;
  const remaining = totals?.unassignedMembers ?? members.filter(member => !member.groupId).length;
  if (!unassigned) return <div lang={locale} className={styles.workspace}>
    {picker}
    <GroupRoster key={selected.id} summary={detail} events={events} canCheck={canCheck} onMemberNavigate={onMemberNavigate} />
  </div>;
  return <div lang={locale} className={styles.workspace}>
    <PageViews defaultView={startInGroup ? "group-detail" : "group-overview"} views={[
      { id: "group-overview", label: "groupOverview" },
      { id: "group-detail", label: "groupByGroup" },
    ]}>
      <PageView view="group-overview">
        <div className={styles.totals}>
          <div><span>{t("groupCount")}</span><strong>{groups.length}</strong></div>
          <div><span>{t("groupSectionActive")}</span><strong>{total}</strong></div>
          <button type="button" onClick={unassigned} aria-haspopup="dialog">
            <span>{t("groupTabsUnassigned")}</span><strong>{remaining}<ChevronRight size={16} aria-hidden /></strong>
          </button>
        </div>
        <div className={styles.period}>
          <span>{attendancePeriodStart(today, weeks).replaceAll("-", ".")} – {today.replaceAll("-", ".")}</span>
          <select value={weeks} aria-label={t("profilePeriod")} onChange={event => setWeeks(Number(event.target.value))}>
            <option value={4}>{t("profileFourWeeks")}</option><option value={12}>{t("profileTwelveWeeks")}</option>
          </select>
        </div>
        {summaries.map(summary => {
          const {group, rows, rates} = summary;
          const count = counts.get(group.id) ?? rows.length;
          return <a className={styles.group} key={group.id} href="#group-detail"
            aria-current={group.id === selected.id ? "true" : undefined}
            onClick={() => { select(group.id); window.scrollTo(0, 0); }}>
            <span className={styles.identity}>
              <span className={styles.name}>{group.name}
                <small>{count}{locale === "ko" ? "명" : " " + t(count === 1 ? "groupTabsMember" : "groupTabsMembers")}</small>
              </span>
              <Leaders summary={summary} inline />
            </span>
            <ChevronRight className={styles.arrow} size={18} aria-hidden />
            {rates && rows.length >= count && <span className={styles.rates}>
              <Rate label={t("atWorshipShort")} rate={rates[0]} />
              <Rate label={t("atGroup")} rate={rates[1]} />
            </span>}
          </a>;
        })}
      </PageView>
      <PageView view="group-detail" activeOnly>
        {picker}
        <GroupRoster key={selected.id} summary={detail} events={events} canCheck={canCheck} onMemberNavigate={onMemberNavigate} />
      </PageView>
    </PageViews>
  </div>;
}

const marks = { "not-expected": [Minus, "participationNotExpected"],
  present: [Check, "profilePresent"], absent: [X, "profileAbsent"],
  excused: [Clock3, "profileExcused"],
} as const;

function History({ recent }: { recent: Mark[] }) {
  const { t } = useLanguage();
  return <span className={styles.history}>
    {recent.length === 0 && <span aria-label={t("groupNoMeeting")}>–</span>}
    {recent.map(({date, status}) => {
      const [Icon, key] = marks[status];
      const label = date + " · " + t(key);
      return <span key={date} className={styles[status]} title={label} role="img" aria-label={label}>
        <Icon size={15} strokeWidth={2.5} aria-hidden />
      </span>;
    })}
  </span>;
}

function GroupRoster({ summary, events, canCheck, onMemberNavigate }: { summary: Summary; events: AttendanceEvent[]; canCheck: boolean; onMemberNavigate: (href: string) => void }) {
  const { t } = useLanguage();
  const { group, rows } = summary;
  const tracked = rows.filter(row => row.stats);
  const followup = tracked.filter(row => row.stats?.some(stat => stat.streak >= 2));
  const labels = [t("atWorshipShort"), t("atGroup")];
  return <>
    <div className={styles.tools}>
      <Leaders summary={summary} />
      {canCheck && isAttendanceVisibleGroup(group) && <Link href={"/attendance?groupId=" + encodeURIComponent(group.id) + "&mode=group"}>
        <CalendarCheck size={16} aria-hidden />{t("groupAttendance")}
      </Link>}
    </div>
    {!rows.length ? <p className="meta">{t("groupTabsEmptyRoster")}</p> : <>
      {!!tracked.length && <div className={styles.columns}>
        <span>{t("groupRecent")}</span><span>{labels[0]}</span><span>{labels[1]}</span>
      </div>}
      {rows.map(({member, stats}) => (
        <Link className={styles.person} key={member.id} href={"/members/" + member.id + "?from=groups"} onNavigate={() => onMemberNavigate("/members/" + member.id)}>
          <span className={styles.personName}><MemberAvatar value={member.customFields.profile_avatar} />
            <span><MemberName inline id={member.id} name={member.displayName} />{member.participationHistory && participationKindAt(member, seattleDate()) !== "regular" && <small> · {t(participationLabels[participationKindAt(member, seattleDate())])}</small>}</span>
          </span>
          {stats ? stats.map((stat, i) => <History key={i} recent={stat.recent} />)
            : <ChevronRight className={styles.arrow} size={16} aria-hidden />}
        </Link>
      ))}
      {!!tracked.length && <div className={styles.legend}>
        {Object.entries(marks).map(([status, [Icon, key]]) => <span key={status}>
          <Icon className={styles[status]} size={14} aria-hidden />{t(key)}
        </span>)}
      </div>}
    </>}
    {!!followup.length && <section className={styles.care}>
      <h2><HeartHandshake size={19} aria-hidden />{t("groupCare")} <small>{followup.length}</small></h2>
      {followup.map(({member, stats}) => (
        <Link key={member.id} href={"/members/" + member.id + "?from=groups#attendance-history"} onNavigate={() => onMemberNavigate("/members/" + member.id)}>
          <strong><MemberName inline id={member.id} name={member.displayName} /></strong>
          <span>{stats?.map(({streak}, i) => streak >= 2 && <span key={i}>
            {labels[i]} {t("groupMissed").replace("{count}", String(streak))}
          </span>)}</span>
        </Link>
      ))}
    </section>}
    {!!tracked.length && <details className={styles.expanded}>
      <summary>{t("groupRateDetail")}</summary>
      <MemberAttendanceRates members={tracked.map(row => row.member)} events={events} groupView />
    </details>}
  </>;
}
