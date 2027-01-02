"use client";

import { ListEmptyState } from "@/components/list-empty-state";
import { actionNotice } from "@/lib/interface-messages";
import { useRecoverableFormAction, type RecoveryState } from "@/components/use-recoverable-form-action";
import { useUnsavedDraftGuard } from "@/components/use-unsaved-draft-guard";
import { newFamilyRegistrationLabel, registeredNewFamilyAssignmentState } from "@/lib/new-family-assignment";


import { useListReturn } from "@/lib/list-return";
import { MemberName } from "@/components/member-name";
import { expectsAttendance, participationKindAt, participationKinds, participationLabels } from "@/lib/member-participation";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import type { WeeklyOverview } from "@/app/operations/overview/weekly";
import weekCss from "./community-week.module.css";
import { ArrowLeftRight, CalendarDays, Check, CheckCheck, Undo2, ChevronLeft, ChevronRight, Globe, Link2, CirclePlay, Camera, Plus, Trash2, Pencil, UserPlus, Settings2, Download, RefreshCw, Search, ArrowUpRight } from "lucide-react";
import { CollectionHeading } from "./collection-heading";
import { ResourceCopy } from "./resource-copy";
import { GroupWorkspace } from "./group-workspace";
import { EditOptions } from "@/components/action-tools";
import { EditableForm } from "@/components/editable-form";
import { memberCategory } from "@/lib/member-interface";
import { AccountKindField, AccountKindOptions } from "@/components/account-kind";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { ActionOptions, IconAction } from "@/components/action-tools";
import { MemberProfilePeek } from "@/components/member-avatar";
import { mergeCommunityCalendarEvents, type BulletinCalendarSource } from "@/lib/community-calendar";
import { validBulletinDate } from "@/lib/bulletin";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { formatClockTime } from "@/lib/clock-time";
import {
  CalendarDayAgenda, CalendarMonthAgenda, CalendarMonthDates, CalendarMonthHeading,
  calendarDate, calendarDateKey, type CalendarDay, type CalendarEventItem,
} from "./calendar-workspace";
import calendarStyles from "./calendar-workspace.module.css";
import { editionDayLabel } from "@/lib/weekly-edition";
import { EditorCloseButton } from "@/components/editor-close-button";
import { restoreAttendanceEvents } from "@/lib/attendance-optimistic";
import { useAttendanceReadState } from "@/components/use-attendance-read-state";
import { AttendanceLineChart } from "@/components/attendance-line-chart";
import { AttendanceFollowup } from "@/components/attendance-followup";
import { AttendanceByMember } from "@/components/attendance-by-member";
import { AttendanceExtraCounts } from "@/components/attendance-extra-counts";
import { AttendanceMemberDialog, AttendanceMemberTrigger, AttendanceReasonFields, AttendanceStatusButton, attendanceEventLabel, checkStatusLabels } from "@/components/attendance-member-overview";
import attendanceCss from "@/components/attendance-overview.module.css";
import { completedAttendanceRange, type AttendanceFollowupDetails } from "@/lib/attendance-followup";
import { attendanceRangeThroughToday, attendancePresetRange, buildDailyGroupAttendance, filterDailyAttendance, inAttendanceRange, type AttendanceRange } from "@/lib/attendance-trend";
import { GroupBulkAssignment } from "@/components/group-bulk-assignment";
import { PageActionDialog } from "./page-action-dialog";
import { MemberBulkEdit } from "./member-bulk-edit";
import { useRouter, useSearchParams } from "next/navigation";
import { useActionState, useEffect, useLayoutEffect, useMemo, useOptimistic, useRef, useState, useTransition, type ReactNode } from "react";
import {
  createAttendanceEvent,
  createCalendarEvent,
  createGroup,
  createImportantLink,
  createMember,
  convertNewFamilyApplicantToMember,
  assignRegisteredNewFamilyGroup,
  deleteAttendanceEvent,
  deleteCalendarEvent,
  deleteGroup,
  deleteImportantLink,
  deleteMemberPermanently,
  deactivateMember,
  exportMembersToGoogleSheet,
  approveMemberLinkRequest,
  rejectMemberLinkRequest,
  reopenMemberLinkRequest,
  reactivateMember,
  renameGroup,
  restoreDeletedAuthUser,
  syncNewFamilyApplicants,
  staffCanDeleteAttendanceSession,
  toggleAttendance,
  toggleBothAttendance,
  toggleLeaderExtraAttendance,
  updateAttendanceExtraCounts,
  updateAttendanceReason,
  updateCalendarEvent,
  updateGroup,
  updateMember,
  updateNewFamilyApplicant,
  type ActionState,
} from "@/app/actions";
import { hasPermission, type Role } from "@/lib/rbac";
import { attendanceDeleteScope, canDeleteMemberRole, canUseDeleteActions } from "@/lib/role-policy";
import { canManageMemberDetail } from "@/lib/member-management";
import type { AppUser, GlobalAppStats, OperationsOverview } from "@/lib/app-page-data";
import type {
  AttendanceExtraCount,
  AttendanceEvent,
  CalendarEvent,
  DeletedAuthUser,
  Group,
  ImportantLink,
  Member,
  MemberLinkRequest,
  MemberStatusMessage,
  NewFamilyApplicant,
} from "@/lib/types";
import {
  defaultMemberFilters,
  updateMemberRosterFilterState,
  filterMembers,
  findPotentialDuplicateMembers,
  isMergedPlaceholderMember,
  isAttendanceRosterMember,
  getAccountKind,
  type AccountKind,
  isStatsExcludedMember,
  type MemberFilters,
} from "@/lib/member-filters";
import { getAttendanceVisibleGroups } from "@/lib/group-filters";
import { isActionableLinkRequest } from "@/lib/member-link-requests";
import {
  baptismStatusOptions,
  calculateKoreanAge,
  ministryOptions,
  getMemberMinistryValues,
  normalizeBaptismStatus,
  normalizeJobValue,
} from "@/lib/member-field-options";
import { roleViewLabels } from "@/lib/role-view";
import { getPageEmoji } from "@/lib/ui-emojis";
import { PageView, PageViews } from "@/components/page-views";
import { NewFamilyGraduates } from "@/components/new-family-graduates";
import { DisclosurePanel } from "@/components/disclosure-panel";
import { MemberLastAttendance } from "@/components/member-last-attendance";
import { MemberAttendanceRates } from "@/components/member-attendance-rates";
import { DeputyRoleControl } from "@/components/permission-center";
import { readNewFamilyField, getNewFamilyAge } from "@/lib/new-family-fields";
import type { PublicLink } from "@/lib/public-links";

type AppDataProps = {
  user: AppUser;
  members: Member[];
  groups: Group[];
  attendanceEvents?: AttendanceEvent[];
  calendarEvents?: CalendarEvent[];
  bulletinCalendar?: BulletinCalendarSource | null;
  bulletinCalendarUnavailable?: boolean;
  attendanceExtraCounts?: AttendanceExtraCount[];
  memberLinkRequests?: MemberLinkRequest[];
  deletedAuthUsers?: DeletedAuthUser[];
  importantLinks?: ImportantLink[];
  memberStatusMessages?: MemberStatusMessage[];
  newFamilyApplicants?: NewFamilyApplicant[];
  globalStats?: GlobalAppStats;
};

type AttendanceFilter = "all" | "present" | "absent" | "excused" | "unrecorded";

const communityLeaderRoleLabels = {
  clergy: "교역자",
  team_leader: "팀장",
  elder: "장로",
  deaconess: "권사",
} as const;

type CommunityLeaderRole = keyof typeof communityLeaderRoleLabels;
const attendanceLeaderLabels: Record<CommunityLeaderRole, MessageKey> = {
  clergy: "atClergy", team_leader: "atTeamLeader", elder: "atElder", deaconess: "atDeaconess",
};

function getCommunityLeaderRole(member: Member): CommunityLeaderRole | "" {
  const value = member.customFields.community_leader_role;
  return value === "clergy" || value === "team_leader" || value === "elder" || value === "deaconess" ? value : "";
}

function isTeamLeaderPlusRole(role: CommunityLeaderRole | "") {
  return role === "team_leader" || role === "elder" || role === "deaconess";
}
type AttendanceStatus = "present" | "absent" | "excused";

const initialActionState: ActionState = { ok: false, message: "" };

const linkIcons = {
  website: Globe,
  links: Link2,
  youtube: CirclePlay,
  instagram: Camera,
  default: Link2,
};

function getHostname(url: string) {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

export function DashboardOverview({
  user, ownGroup, attendanceShortcutEvent, metrics, dashboardInsights, summaries, weekly, sundays, care, careGroup, unassigned, participation,
}: OperationsOverview & { weekly?: WeeklyOverview }) {
  const { t } = useLanguage();
  const latest = sundays[0];
  const { applicants, service } = weekly ?? {};
  const attendanceCell = (value: number | null, prior?: number | null) => {
    if (value === null) return "—";
    if (prior == null) return value;
    const change = value - prior;
    return <>{value} <small>({change > 0 ? "+" : ""}{change})</small></>;
  };
  const statisticsSummary = dashboardInsights.statisticsSummary;
  const shortcuts: Array<{ href: string; label: MessageKey; detail: string }> = [];
  if (ownGroup && attendanceShortcutEvent) {
    shortcuts.push({
      href: `/attendance?eventId=${attendanceShortcutEvent.id}&groupId=${ownGroup.id}&mode=group#attendance-checklist`,
      label: "communityReviewOwnGroup",
      detail: `${ownGroup.name} · ${attendanceShortcutEvent.eventDate}`,
    });
  }
  if (hasPermission(user.role, "attendance:read")) {
    shortcuts.push({ href: "/attendance#attendance-stats", label: "communityReviewAttendance", detail: latest?.worship != null ? `${latest.date} · ${t("communityWorshipDelta")} ${latest.worship}` : t("communityReviewAttendanceDetail") });
  }
  if (weekly?.family || hasPermission(user.role, "new-family:read")) {
    shortcuts.push({ href: "/new-family", label: "communityReviewNewcomers", detail: applicants ? [
      t("newFamilyStateNew") + " " + applicants.fresh, t("newFamilyStateContacted") + " " + applicants.contacted,
      t("communityTraining") + " " + applicants.attending, t("newFamilyStateCompleted") + " " + applicants.completed,
    ].join(" · ") : t("communityReviewNewcomersDetail") });
  }
  if (weekly?.worship || hasPermission(user.role, "roles:manage") || user.role === "leader") {
    shortcuts.push({ href: "/worship", label: "communityReviewWorship", detail: service
      ? `${service.day} · ${t("communityDone")} ${service.done}/${service.total} · ${t("communityReviewCount")} ${service.review}`
      : t("communityReviewWorshipDetail") });
  }
  return (
    <>
      <div className="editorial-dashboard">
      <PageHeader eyebrow="NEWAVE COMMUNITY · SEATTLE" title={t("operationsOverview")} user={user} />
      <PageViews defaultView="overview-metrics" views={[
        { id: "overview-metrics", label: "viewOverview" },
        { id: "statistics-summary", label: "viewStatistics", aliases: ["job-distribution", "age-distribution"] },
        { id: "group-roster", label: "viewGroupRoster", aliases: ["group-summary"] },
        { id: "ministry-roster", label: "viewMinistries" },
      ]}>

      <PageView view="overview-metrics">
      {shortcuts.length > 0 && (
        <section className="panel">
          <div className="panel-heading"><h2>{t("communityReviewTitle")}</h2></div>
          <div className="group-summary p2-overview-shortcuts">
            {shortcuts.map(({ href, label, detail }) => (
              <Link key={href} className="summary-row" href={href} prefetch={false}>
                <div className="person-block">
                  <strong>{t(label)}</strong>
                  <span>{detail}</span>
                </div>
                <ChevronRight size={18} aria-hidden="true" />
              </Link>
            ))}
          </div>
        </section>
      )}

      <section className="panel">
        <div className="panel-heading"><h2 id="community-week">{t("communityWeekly")}</h2></div>
        <table className={weekCss.trend} aria-labelledby="community-week" aria-describedby="community-week-note">
          <thead><tr>
            <th scope="col">{t("communityDay")}</th>
            <th scope="col">{t("communityWorship")}</th>
            <th scope="col">{t("communityMeeting")}</th>
          </tr></thead>
          <tbody>
            {sundays.map(({ date, worship, meeting }, index) => (
              <tr key={date}>
                <th scope="row"><time dateTime={date}>{date.slice(5).replace("-", "/")}</time></th>
                <td>{attendanceCell(worship, sundays[index + 1]?.worship)}</td>
                <td>{attendanceCell(meeting, sundays[index + 1]?.meeting)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className={weekCss.note} id="community-week-note">{t("communityWeeklyNote")}</p>
        {participation && <p className={weekCss.note}>
          {participation.date} · {attendanceEventLabel(participation.title, t)} · {t("participationRegistered")} {participation.registered} / {t("participationExpected")} {participation.expected} / {t("participationActual")} {participation.actual} · {t("participationRate")} {participation.rate === null ? "—" : participation.rate + "%"}
        </p>}
      </section>

      <div className="metric-grid" id="overview-metrics">
        <article className="metric-card">
          <span>{t("communityActiveMembers")}</span>
          <strong>{metrics.activeMembers}</strong>
          <small>{t("communityActiveMembersDetail")}</small>
        </article>
        {care !== null && (
          <article className="metric-card">
            <span>{t("communityCare")}</span>
            <strong>{care}</strong>
            <small>{careGroup || t("communityCareDetail")}</small>
          </article>
        )}
        <article className="metric-card">
          <span>{t("groups")}</span>
          <strong>{metrics.groups}</strong>
          <small>{t("communityUnassigned")} {unassigned}</small>
        </article>
        <article className="metric-card">
          <span>{t("communityTotalMembers")}</span>
          <strong>{metrics.totalMembers}</strong>
          <small>{t("communityTotalMembersDetail")}</small>
        </article>
        <article className="metric-card">
          <span>{t("communityInactiveMembers")}</span>
          <strong>{metrics.inactiveMembers}</strong>
          <small>{t("communityInactiveMembersDetail")}</small>
        </article>
      </div>
      </PageView>

      <PageView view="statistics-summary" activeOnly>
      <DashboardStatisticsSummary summary={statisticsSummary} />
      </PageView>
      <DashboardRosterInsights insights={dashboardInsights} />

      <PageView view="group-roster" activeOnly>
      <div className="dashboard-layout single-panel-layout">
        <GroupSummaryPanel summaries={summaries} />
      </div>
      </PageView>
      </PageViews>
      </div>
    </>
  );
}

const attendanceOverviewTitleOrder = ["주일 예배", "순모임"] as const;

function getAttendanceOverviewEvents(events: AttendanceEvent[], selectedEventId?: string) {
  return attendanceOverviewTitleOrder.flatMap((title) => {
    const matchingEvents = events.filter((event) => event.title === title);
    const selectedEvent = matchingEvents.find((event) => event.id === selectedEventId);
    const event = selectedEvent ?? matchingEvents[0];
    return event ? [event] : [];
  });
}

function formatShortDateTime(value: string, locale: "en" | "ko") {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ko-KR", {
    timeZone: "America/Los_Angeles",
    year: "numeric",
    timeZoneName: "short",
    month: "numeric",
    day: "numeric",
    hour: "numeric", hour12: true,
    minute: "2-digit",
  }).format(date);
}

type InsightMember = {
  id: string;
  name: string;
  meta?: string;
  age?: number;
};

type BirthdayInsightMember = InsightMember & {
  day: number;
};

type InsightBucket = {
  unassigned?: boolean;
  label: string;
  members: InsightMember[];
};

type BirthdayMonthBucket = {
  month: number;
  label: string;
  members: BirthdayInsightMember[];
};

type DashboardInsights = {
  statisticsSummary: StatisticsSummary;
  upcomingBirthdays: BirthdayMonthBucket[];
  birthdayMonths: BirthdayMonthBucket[];
  groupRosters: InsightBucket[];
  ministryRosters: InsightBucket[];
  jobDistribution: InsightBucket[];
  ageDistribution: InsightBucket[];
};

type StatSummaryRow = {
  label: string;
  count: number;
  ratio: number;
};

type StatisticsSummary = {
  totalMembers: number;
  gender: StatSummaryRow[];
  age: StatSummaryRow[];
  job: StatSummaryRow[];
  ministry: StatSummaryRow[];
};

function DashboardStatisticsSummary({ summary }: { summary: StatisticsSummary }) {
  const { t } = useLanguage();
  return (
    <section className="panel statistics-panel" id="statistics-summary">
      <div className="panel-heading">
        <div>
          <h2>{t("uiSummary")}</h2>
          <span>{t("uiActiveMembers")} {t("uiBaseSuffix").replace("{count}", String(summary.totalMembers))}</span>
        </div>
      </div>

      <div className="statistics-layout">
        <article className="statistics-table-card">
          <div className="statistics-table-heading">
            <strong>{t("uiCategory")}</strong>
            <span>{t("uiRatio")}</span>
          </div>
          <StatisticsTableGroup title={t("uiGenderStats")} rows={summary.gender} />
          <StatisticsTableGroup title={t("uiAgeStats")} rows={summary.age} />
          <StatisticsTableGroup title={t("uiOccupationStats")} rows={summary.job} />
          <StatisticsTableGroup title={t("uiMinistryStats")} rows={summary.ministry} />
        </article>

        <div className="statistics-chart-grid">
          <StatisticsBarCard title={t("uiGender")} rows={summary.gender} />
          <StatisticsBarCard title={t("uiAges")} rows={summary.age.filter((row) => row.label !== "미입력")} />
          <StatisticsBarCard title={t("uiOccupations")} rows={summary.job} />
          <StatisticsBarCard title={t("uiParticipation")} rows={summary.ministry} />
        </div>
      </div>
    </section>
  );
}

function StatisticsTableGroup({ title, rows }: { title: string; rows: StatSummaryRow[] }) {
  const { t } = useLanguage();
  return (
    <div className="statistics-table-group">
      <strong>{title}</strong>
      {rows.map((row) => (
        <div className="statistics-table-row" key={row.label}>
          <span>{memberCategory(row.label, t)}</span>
          <span>
            {row.count}{t("uiCountDivider")} {formatPercent(row.ratio)}
          </span>
        </div>
      ))}
    </div>
  );
}

function StatisticsBarCard({ title, rows }: { title: string; rows: StatSummaryRow[] }) {
  const { t } = useLanguage();
  const visibleRows = rows.length ? rows : [{ label: t("uiNoData"), count: 0, ratio: 0 }];

  return (
    <article className="statistics-chart-card">
      <h3>{title}</h3>
      <div className="statistics-bars">
        {visibleRows.map((row) => (
          <div className="statistics-bar-row" key={row.label}>
            <div className="statistics-bar-label">
              <span>{memberCategory(row.label, t)}</span>
              <strong>
                {row.count}{t("uiCountDivider")} {formatPercent(row.ratio)}
              </strong>
            </div>
            <div className="statistics-bar-track" aria-hidden="true">
              <span style={{ width: `${Math.max(row.ratio, row.count > 0 ? 4 : 0)}%` }} />
            </div>
          </div>
        ))}
      </div>
    </article>
  );
}

function DashboardRosterInsights({ insights }: { insights: OperationsOverview["dashboardInsights"] }) {
  const { t } = useLanguage();
  return (
    <div className="dashboard-insights">

      <PageView view="group-roster" activeOnly>
      <section className="panel insight-panel" id="group-roster">
        <div className="panel-heading">
          <div>
            <h2>{t("uiGroups")}</h2>
            <span>{t("uiRosters")}</span>
          </div>
        </div>
        <div className="insight-card-grid">
          {insights.groupRosters.map((group) => (
            <RosterBucketCard bucket={group} groupRoster emptyLabel={t("uiNoMembers")} key={group.label} />
          ))}
        </div>
      </section>
      </PageView>

      <PageView view="ministry-roster" activeOnly>
      <section className="panel insight-panel" id="ministry-roster">
        <div className="panel-heading">
          <div>
            <h2>{t("uiMinistries")}</h2>
            <span>{t("uiTeamLists")}</span>
          </div>
        </div>
        <div className="insight-card-grid compact">
          {insights.ministryRosters.map((team) => (
            <RosterBucketCard bucket={team} emptyLabel={t("uiNoAssignments")} key={team.label} />
          ))}
        </div>
      </section>
      </PageView>

      <PageView view="statistics-summary" activeOnly>
      <section className="dashboard-insight-row">
        <div className="panel insight-panel" id="job-distribution">
          <div className="panel-heading">
            <div>
              <h2>{t("uiJobs")}</h2>
              <span>{t("uiJobRoster")}</span>
            </div>
          </div>
          <div className="insight-stack">
            {insights.jobDistribution.map((bucket) => (
              <RosterBucketCard bucket={bucket} emptyLabel={t("uiNone")} key={bucket.label} />
            ))}
          </div>
        </div>

        <div className="panel insight-panel" id="age-distribution">
          <div className="panel-heading">
            <div>
              <h2>{t("uiAges")}</h2>
              <span>{t("uiAgeBasis")}</span>
            </div>
          </div>
          <div className="insight-stack">
            {insights.ageDistribution.map((bucket) => (
              <RosterBucketCard bucket={bucket} emptyLabel={t("uiNone")} key={bucket.label} />
            ))}
          </div>
        </div>
      </section>
      </PageView>
    </div>
  );
}

function RosterBucketCard({ bucket, emptyLabel, groupRoster }: { groupRoster?: boolean; bucket: InsightBucket; emptyLabel: string }) {
  const { t } = useLanguage();
  return (
    <article className="mini-roster-card">
      <div className="mini-roster-heading">
        <strong>{groupRoster && !bucket.unassigned ? bucket.label : memberCategory(bucket.label, t)}</strong>
        <span>{t("uiCountSuffix").replace("{count}", String(bucket.members.length))}</span>
      </div>
      <MemberChipList groupRoster={groupRoster} emptyLabel={emptyLabel} members={bucket.members} />
    </article>
  );
}

function MemberChipList({ members, emptyLabel, groupRoster }: { members: InsightMember[]; emptyLabel: string; groupRoster?: boolean }) {
  const { t } = useLanguage();
  if (members.length === 0) {
    return <span className="empty-mini-roster">{emptyLabel}</span>;
  }

  return (
    <div className="insight-member-list">
      {members.map((member) => (
        <span className="insight-member-chip" key={`${member.id}-${member.meta ?? ""}`}>
          <MemberName id={member.id} name={member.name} />
          {member.age !== undefined ? <small>{t("uiAge").replace("{age}", String(member.age))}</small> : member.meta ? <small>{groupRoster ? memberCategory(member.meta, t) : member.meta}</small> : null}
        </span>
      ))}
    </div>
  );
}

function buildDashboardInsights(members: Member[], groups: Group[]): DashboardInsights {
  const sortedMembers = [...members].sort((a, b) => a.name.localeCompare(b.name));

  return {
    statisticsSummary: buildStatisticsSummary(sortedMembers),
    upcomingBirthdays: buildUpcomingBirthdayMonths(sortedMembers),
    birthdayMonths: buildBirthdayMonths(sortedMembers),
    groupRosters: buildGroupRosters(sortedMembers, groups),
    ministryRosters: buildMinistryRosters(sortedMembers),
    jobDistribution: buildJobDistribution(sortedMembers),
    ageDistribution: buildAgeDistribution(sortedMembers),
  };
}

function buildUpcomingBirthdayMonths(members: Member[], today = new Date()): BirthdayMonthBucket[] {
  const currentMonth = today.getMonth() + 1;
  const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1;
  const birthdayMonths = buildBirthdayMonths(members);

  return [currentMonth, nextMonth].map((month, index) => ({
    ...birthdayMonths[month - 1],
    label: index === 0 ? "이번달" : "다음달",
  }));
}

function buildStatisticsSummary(members: Member[]): StatisticsSummary {
  const genderCounts = countByLabels(members, ["남", "여", "미입력"], (member) => {
    const gender = getCustomFieldString(member, "gender");
    return gender === "남" || gender === "여" ? gender : "미입력";
  });
  const ageCounts = countByLabels(members, ["10대", "20대", "30대", "40대 이상", "미입력"], getAgeBucketLabel);
  const jobCounts = countByLabels(members, ["학생", "사회인", "기타", "미입력"], getJobBucketLabel);
  const ministryCounts = buildMinistrySummaryRows(members);

  return {
    totalMembers: members.length,
    gender: toStatRows(genderCounts, members.length),
    age: toStatRows(ageCounts, members.length),
    job: toStatRows(jobCounts, members.length),
    ministry: ministryCounts,
  };
}

function buildBirthdayMonths(members: Member[]): BirthdayMonthBucket[] {
  return Array.from({ length: 12 }, (_, index) => {
    const month = index + 1;
    const monthMembers: BirthdayInsightMember[] = [];

    for (const member of members) {
      const birthdate = getCustomFieldString(member, "birthdate");
      const [, birthMonth, birthDay] = birthdate.split("-").map(Number);
      if (birthMonth !== month || !birthDay) continue;

      monthMembers.push({
        id: member.id,
        name: member.displayName,
        day: birthDay,
        meta: `${birthDay}일${member.groupName ? ` · ${member.groupName}` : ""}`,
      });
    }

    monthMembers.sort((a, b) => a.day - b.day || a.name.localeCompare(b.name));

    return { month, label: `${month}월`, members: monthMembers };
  });
}

function buildGroupRosters(members: Member[], groups: Group[]): InsightBucket[] {
  const groupBuckets = groups.map((group) => ({
    label: group.name,
    members: members
      .filter((member) => member.groupId === group.id)
      .map((member) => ({
        id: member.id,
        name: member.displayName,
        meta: member.id === group.leaderMemberId ? "리더" : undefined,
      })),
  }));

  const unassignedMembers = members
    .filter((member) => !member.groupId)
    .map((member) => ({ id: member.id, name: member.displayName, meta: "미배정" }));

  return [...groupBuckets, { label: "미배정", unassigned: true, members: unassignedMembers }];
}

function buildMinistryRosters(members: Member[]): InsightBucket[] {
  const buckets = new Map<string, InsightMember[]>();
  for (const option of ministryOptions) buckets.set(option, []);
  buckets.set("미입력", []);

  for (const member of members) {
    const ministries = getMemberMinistryValues(member.customFields);
    const uniqueMinistries = [...new Set(ministries)];

    if (uniqueMinistries.length === 0) {
      buckets.get("미입력")?.push({ id: member.id, name: member.displayName, meta: member.groupName || undefined });
      continue;
    }

    for (const ministry of uniqueMinistries) {
      if (!buckets.has(ministry)) buckets.set(ministry, []);
      buckets.get(ministry)?.push({ id: member.id, name: member.displayName, meta: member.groupName || undefined });
    }
  }

  return [...buckets.entries()].map(([label, bucketMembers]) => ({ label, members: bucketMembers }));
}

function buildJobDistribution(members: Member[]): InsightBucket[] {
  const labels = ["학생", "사회인", "기타", "미입력"];
  const buckets = new Map(labels.map((label) => [label, [] as InsightMember[]]));

  for (const member of members) {
    const normalizedJob = normalizeJobValue(getCustomFieldString(member, "job"));
    const bucketLabel = getJobBucketLabel(member);
    buckets.get(bucketLabel)?.push({
      id: member.id,
      name: member.displayName,
      meta: bucketLabel === "기타" && normalizedJob !== "기타" ? normalizedJob : member.groupName || undefined,
    });
  }

  return labels.map((label) => ({ label, members: buckets.get(label) ?? [] }));
}

function buildAgeDistribution(members: Member[]): InsightBucket[] {
  const labels = ["10대", "20대", "30대", "40대 이상", "미입력"];
  const buckets = new Map(labels.map((label) => [label, [] as InsightMember[]]));

  for (const member of members) {
    const age = Number(calculateKoreanAge(getCustomFieldString(member, "birthdate")));
    const label = getAgeBucketLabel(member);

    buckets.get(label)?.push({
      id: member.id,
      name: member.displayName,
      meta: label === "미입력" ? member.groupName || undefined : undefined,
      age: label === "미입력" ? undefined : age,
    });
  }

  return labels.map((label) => ({ label, members: buckets.get(label) ?? [] }));
}

function buildMinistrySummaryRows(members: Member[]): StatSummaryRow[] {
  const uniqueAssignedMemberIds = new Set<string>();
  const teamRows = ministryOptions.map((ministry) => {
    const assignedMembers = members.filter((member) => getMemberMinistries(member).includes(ministry));
    for (const member of assignedMembers) uniqueAssignedMemberIds.add(member.id);
    return {
      label: ministry,
      count: assignedMembers.length,
      ratio: calculateRatio(assignedMembers.length, members.length),
    };
  });

  return [
    ...teamRows,
    {
      label: "총 사역자 수",
      count: uniqueAssignedMemberIds.size,
      ratio: calculateRatio(uniqueAssignedMemberIds.size, members.length),
    },
    {
      label: "미배정",
      count: Math.max(members.length - uniqueAssignedMemberIds.size, 0),
      ratio: calculateRatio(Math.max(members.length - uniqueAssignedMemberIds.size, 0), members.length),
    },
  ];
}

function countByLabels(members: Member[], labels: string[], getLabel: (member: Member) => string): Map<string, number>;
function countByLabels(members: Member[], labels: string[], getLabel: (member: Member) => string) {
  const counts = new Map(labels.map((label) => [label, 0]));
  for (const member of members) {
    const label = getLabel(member);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }
  return counts;
}

function toStatRows(counts: Map<string, number>, total: number): StatSummaryRow[] {
  return [...counts.entries()].map(([label, count]) => ({
    label,
    count,
    ratio: calculateRatio(count, total),
  }));
}

function calculateRatio(count: number, total: number) {
  return total ? Math.round((count / total) * 1000) / 10 : 0;
}

function formatPercent(value: number) {
  return `${value.toFixed(1)}%`;
}

function getJobBucketLabel(member: Member) {
  const normalizedJob = normalizeJobValue(getCustomFieldString(member, "job"));
  if (normalizedJob === "직장인" || normalizedJob === "사회인") return "사회인";
  if (normalizedJob === "학생") return "학생";
  if (!normalizedJob) return "미입력";
  return "기타";
}

function getAgeBucketLabel(member: Member) {
  const age = Number(calculateKoreanAge(getCustomFieldString(member, "birthdate")));
  if (!Number.isFinite(age) || age <= 0) return "미입력";
  if (age < 20) return "10대";
  if (age < 30) return "20대";
  if (age < 40) return "30대";
  return "40대 이상";
}

function getMemberMinistries(member: Member) {
  return getMemberMinistryValues(member.customFields);
}

function getCustomFieldString(member: Member, key: string) {
  const value = member.customFields[key];
  return typeof value === "string" || typeof value === "number" ? String(value).trim() : "";
}

const sundayWorshipTime = "14:00";
const calendarEventTypeLabels: Record<CalendarEvent["eventType"], MessageKey> = {
  event: "calendarEventKind",
  meeting: "calendarMeetingKind",
  notice: "calendarNoticeKind",
};

function useCalendarSelection(today: string) {
  const params = useSearchParams();
  const dates = params?.getAll("date") ?? [];
  const linkedDate = dates.length === 1 && validBulletinDate(dates[0]) ? dates[0] : today;
  // Move keyboard focus immediately. On Back/Forward the new URL takes precedence.
  const [pending, setPending] = useState<{ source: typeof params; date: string }>();
  const selected = pending?.source === params ? pending.date : linkedDate;

  function select(date: string) {
    if (!validBulletinDate(date)) return;
    setPending({ source: params, date });
    const url = new URL(window.location.href);
    url.searchParams.set("date", date);
    if (url.href === window.location.href) return;
    try {
      window.history.replaceState(null, "", url);
    } catch {
      // WebKit can throttle repeated history writes. Keep the calendar usable.
    }
  }

  return [selected, select] as const;
}

export function CalendarPageContent({
  delegated = false, user, members, groups, attendanceEvents = [], calendarEvents = [],
  globalStats, bulletinCalendar = null, bulletinCalendarUnavailable = false, today = pacificCalendarToday(),
}: AppDataProps & { delegated?: boolean; today?: string }) {
  const { t, locale } = useLanguage();
  const [selectedCalendarDateKey, selectCalendarDate] = useCalendarSelection(today);
  const visibleMonth = calendarDate(selectedCalendarDateKey.slice(0, 7) + "-01");
  const monthYear = visibleMonth.getFullYear();
  const monthIndex = visibleMonth.getMonth();
  const monthStart = calendarDateKey(visibleMonth);
  const canFollowAdminLinks = hasPermission(user.role, "roles:manage");
  const canManageCalendar = delegated || canFollowAdminLinks;
  const [editingCalendarEvent, setEditingCalendarEvent] = useState<CalendarEvent | null>(null);
  const [newEventDate, setNewEventDate] = useState(today);
  const [createCalendarEventState, createCalendarEventAction, isCreatingCalendarEvent] = useActionState(createCalendarEvent, initialActionState);
  const [updateCalendarEventState, updateCalendarEventAction, isUpdatingCalendarEvent] = useActionState(updateCalendarEvent, initialActionState);
  const [deleteCalendarEventState, deleteCalendarEventAction, isDeletingCalendarEvent] = useActionState(deleteCalendarEvent, initialActionState);
  const birthdayMonths =
    globalStats?.dashboardInsights.birthdayMonths ??
    buildDashboardInsights(
      members.filter((member) => member.status !== "inactive" && !isStatsExcludedMember(member)),
      groups,
    ).birthdayMonths;
  const birthdaysByDay = useMemo(() => {
    const bucket = birthdayMonths[monthIndex]?.members ?? [];
    const nextMap = new Map<number, BirthdayInsightMember[]>();
    for (const member of bucket) {
      const current = nextMap.get(member.day) ?? [];
      current.push(member);
      nextMap.set(member.day, current);
    }
    return nextMap;
  }, [birthdayMonths, monthIndex]);
  const worshipEventsByDate = useMemo(() => {
    const nextMap = new Map<string, AttendanceEvent>();
    for (const event of attendanceEvents) {
      if (event.title !== "주일 예배") continue;
      if (!nextMap.has(event.eventDate)) nextMap.set(event.eventDate, event);
    }
    return nextMap;
  }, [attendanceEvents]);
  const calendarDays = useMemo(() => buildCalendarDays(monthYear, monthIndex, today), [monthYear, monthIndex, today]);
  const communityEvents = useMemo(() =>
    mergeCommunityCalendarEvents(calendarEvents, bulletinCalendar, monthStart, locale),
  [calendarEvents, bulletinCalendar, monthStart, locale]);
  const eventsByDate = useMemo(() => {
    const nextMap = new Map<string, CalendarEventItem[]>();

    for (const day of calendarDays) {
      if (!day.isCurrentMonth) continue;

      const birthdays = birthdaysByDay.get(day.day) ?? [];
      for (const birthday of birthdays) {
        addCalendarEvent(nextMap, {
          id: "birthday-" + day.dateKey + "-" + birthday.id,
          dateKey: day.dateKey,
          type: "birthday",
          title: birthday.name,
          meta: [t("calendarBirthdayKind"), birthday.meta?.split(" · ").slice(1).join(" · ")].filter(Boolean).join(" · "),
          href: canFollowAdminLinks ? "/members?memberId=" + birthday.id : undefined,
        });
      }

      const dayEvents = communityEvents.filter((event) => event.eventDate === day.dateKey);
      const isSunday = day.date.getDay() === 0;
      if (isSunday && !dayEvents.some(event => event.isSundayWorship)) {
        const worshipEvent = worshipEventsByDate.get(day.dateKey);
        addCalendarEvent(nextMap, {
          id: "worship-" + day.dateKey,
          dateKey: day.dateKey,
          type: "worship",
          title: t("calendarSundayWorship"),
          time: sundayWorshipTime,
          meta: [formatClockTime(sundayWorshipTime, locale), t(worshipEvent ? "calendarAttendanceLinked" : "calendarWorshipPlanned")].join(" · "),
          href: worshipEvent && canFollowAdminLinks ? "/attendance?eventId=" + worshipEvent.id : canFollowAdminLinks ? "/attendance#event-setup" : undefined,
          isPlanned: !worshipEvent,
        });
      }

      for (const event of dayEvents) {
        const source = event.bulletin ? t("calendarBulletinSource") : t(calendarEventTypeLabels[event.manual!.eventType]);
        const worship = isSunday && event.isSundayWorship;
        const time = event.time || (worship ? sundayWorshipTime : "");
        const allDay = event.allDay && !worship;
        addCalendarEvent(nextMap, {
          id: "calendar-" + event.id,
          dateKey: event.eventDate,
          type: "custom",
          title: worship ? t("calendarSundayWorship") : event.title,
          meta: [allDay ? t("sermonAllDay") : formatClockTime(time, locale), source].filter(Boolean).join(" · "),
          sourceEvent: event.manual,
          // A manual event may start with the same time that now appears in its heading.
          description: event.manual && event.time && event.description.startsWith(event.time)
            ? event.description.replace(/^\d{2}:\d{2}(?:\s*·\s*|\s*\n|\s*$)/, "") : event.description,
          time: allDay ? "00:00" : time,
          bulletin: event.bulletin,
          externalUrl: event.url,
        });
      }
    }

    for (const events of nextMap.values()) {
      events.sort((first, second) => (first.time || "99:99").localeCompare(second.time || "99:99") || calendarEventSortOrder(first) - calendarEventSortOrder(second));
    }
    return nextMap;
  }, [birthdaysByDay, calendarDays, communityEvents, canFollowAdminLinks, worshipEventsByDate, locale, t]);
  const selectedEvents = eventsByDate.get(selectedCalendarDateKey) ?? [];
  const nextEventDate = [...eventsByDate.keys()].find((date) => date > selectedCalendarDateKey);

  function moveMonth(offset: number) {
    const firstDate = calendarDateKey(new Date(monthYear, monthIndex + offset, 1));
    selectCalendarDate(today.slice(0, 7) === firstDate.slice(0, 7) ? today : firstDate);
  }

  function renderCalendarActions(item: CalendarEventItem) {
    const source = item.sourceEvent;
    if (!canManageCalendar || !source) return null;
    return <div className={calendarStyles.eventActions}>
      <EditOptions disabled={isDeletingCalendarEvent || isUpdatingCalendarEvent}>
        <button type="button" onClick={() => { setEditingCalendarEvent(source); window.location.hash = "calendar-edit"; }}>
          <Pencil size={17} aria-hidden="true" />{t("editContent")}
        </button>
        <form action={deleteCalendarEventAction} onSubmit={(event) => { if (!window.confirm(t("editDeleteConfirm"))) event.preventDefault(); }}>
          <input name="id" type="hidden" value={source.id} />
          <button className="danger-text-button compact-button" type="submit" disabled={isDeletingCalendarEvent}>
            <Trash2 size={17} aria-hidden="true" />{t("editDeleteLabel")}
          </button>
        </form>
      </EditOptions>
    </div>;
  }

  const monthHeading = <CalendarMonthHeading month={visibleMonth} onMove={moveMonth} onToday={() => selectCalendarDate(today)} />;

  return (
    <div className={calendarStyles.workspace} lang={locale}>
      <header data-help-row className={calendarStyles.titleBar}>
        <h1>{t("calendar")}<TitleHelp /></h1>
        {canManageCalendar && <a href="#calendar-edit" className={calendarStyles.addEvent} onClick={() => {
          setEditingCalendarEvent(null);
          setNewEventDate(selectedCalendarDateKey);
        }}>
          <Plus size={18} aria-hidden="true" />{t("calendarAddEvent")}
        </a>}
      </header>
      {bulletinCalendarUnavailable && <p className={calendarStyles.notice} role="status">{t("calendarBulletinUnavailable")}</p>}

      <PageViews defaultView="calendar-month" views={[
        { id: "calendar-month", label: "viewMonth" },
        { id: "calendar-list", label: "viewSchedule" },
        ...(canManageCalendar ? [{ id: "calendar-edit", label: "viewCalendarEdit" as const, navigation: false }] : []),
      ]}>
        <PageView view="calendar-month" activeOnly>
          <section className={calendarStyles.monthLayout} id="calendar-month" aria-label={t("viewMonth")}>
            <div className={calendarStyles.monthSheet}>
              {monthHeading}
              <CalendarMonthDates days={calendarDays} selected={selectedCalendarDateKey} events={eventsByDate} onSelect={selectCalendarDate} />
            </div>
            <CalendarDayAgenda dateKey={selectedCalendarDateKey} items={selectedEvents} nextDate={nextEventDate}
              onSelect={selectCalendarDate} renderActions={renderCalendarActions} />
          </section>
        </PageView>
        <PageView view="calendar-list" activeOnly>
          <section className={calendarStyles.monthAgenda} id="calendar-list" aria-label={t("viewSchedule")}>
            {monthHeading}
            <CalendarMonthAgenda events={eventsByDate} renderActions={renderCalendarActions} />
          </section>
        </PageView>
        {canManageCalendar && <PageView view="calendar-edit">
          <section className={calendarStyles.editor + " calendar-event-editor"} id="calendar-edit" aria-labelledby="calendar-editor-title">
            <h2 id="calendar-editor-title">{t(editingCalendarEvent ? "calendarEditEvent" : "calendarAddEvent")}</h2>
            <form action={editingCalendarEvent ? updateCalendarEventAction : createCalendarEventAction}
              className="calendar-event-form" key={editingCalendarEvent?.id ?? newEventDate}>
              {editingCalendarEvent && <input name="id" type="hidden" value={editingCalendarEvent.id} />}
              <label>
                {t("calendarEventDate")}
                <input name="eventDate" type="date" defaultValue={editingCalendarEvent?.eventDate ?? newEventDate} required />
              </label>
              <label>
                {t("calendarEventType")}
                <select name="eventType" defaultValue={editingCalendarEvent?.eventType ?? "event"}>
                  {Object.entries(calendarEventTypeLabels).map(([value, key]) => <option value={value} key={value}>{t(key)}</option>)}
                </select>
              </label>
              <label className="full-width">
                {t("calendarEventTitle")}
                <input name="title" defaultValue={editingCalendarEvent?.title ?? ""} required />
              </label>
              <label className="full-width">
                {t("calendarEventDescription")}
                <textarea name="description" defaultValue={editingCalendarEvent?.description ?? ""} />
              </label>
              <div className="calendar-editor-actions full-width">
                {editingCalendarEvent && <button className="secondary-button" type="button" onClick={() => setEditingCalendarEvent(null)}>
                  {t("calendarCancel")}
                </button>}
                <button className="primary-button" type="submit" disabled={isCreatingCalendarEvent || isUpdatingCalendarEvent}>
                  {t(editingCalendarEvent ? "calendarSaveEvent" : "calendarAddEvent")}
                </button>
              </div>
              <ActionMessage state={editingCalendarEvent ? updateCalendarEventState : createCalendarEventState} />
            </form>
          </section>
        </PageView>}
      </PageViews>
      <ActionMessage state={deleteCalendarEventState} />
    </div>
  );
}

function buildCalendarDays(year: number, monthIndex: number, todayKey: string): CalendarDay[] {
  const firstDay = new Date(year, monthIndex, 1, 12);
  const daysInMonth = new Date(year, monthIndex + 1, 0, 12).getDate();
  const weekday = firstDay.getDay();
  const gridLength = Math.ceil((daysInMonth + weekday) / 7) * 7;

  return Array.from({ length: gridLength }, (_, index) => {
    const date = new Date(year, monthIndex, index + 1 - weekday, 12);
    const dateKey = calendarDateKey(date);
    return {
      date,
      dateKey,
      day: date.getDate(),
      isCurrentMonth: date.getMonth() === monthIndex,
      isToday: dateKey === todayKey,
    };
  });
}

function addCalendarEvent(eventsByDate: Map<string, CalendarEventItem[]>, event: CalendarEventItem) {
  const current = eventsByDate.get(event.dateKey) ?? [];
  current.push(event);
  eventsByDate.set(event.dateKey, current);
}

function calendarEventSortOrder(event: CalendarEventItem) {
  if (event.type === "worship") return 0;
  if (event.type === "custom") return 1;
  return 2;
}

// Keep roster editors in the browser's top layer, above the sticky header and dock.
function ManagementDialog({ children, backdrop, panel, id, labelledBy, onDismiss }: {
  children: ReactNode;
  backdrop: string;
  panel: string;
  id?: string;
  labelledBy: string;
  onDismiss: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return <dialog ref={ref} className={`management-overlay ${backdrop}`} aria-labelledby={labelledBy}
    onCancel={event => { event.preventDefault(); onDismiss(); }} onClick={event => {
      if (event.target === event.currentTarget) onDismiss();
    }}>
    <section id={id} className={panel}>{children}</section>
  </dialog>;
}

export function MembersManager({ user, members, groups, attendanceEvents = [] }: AppDataProps) {
  const [memberDeleteOpen, setMemberDeleteOpen] = useState(false);
  const deleteMemberForm = useRef<HTMLFormElement>(null);
  const { restored, remember } = useListReturn<{ filters: MemberFilters; showInactive: boolean }>(user.id + ":" + user.role, "members");
  const [rosterFilters, setRosterFilters] = useState(() => updateMemberRosterFilterState(
    { filters: restored?.filters ?? defaultMemberFilters, showInactive: restored?.showInactive ?? false }, { filters: {} },
  ));
  const { filters, showInactive } = rosterFilters;
  const [createKind, setCreateKind] = useState<AccountKind>("member");
  const [editKind, setEditKind] = useState<AccountKind | null>(null);
  const [selectedMemberId, setSelectedMemberId] = useState("");
  const [memberDetailMessageMemberId, setMemberDetailMessageMemberId] = useState<string | null>(null);
  const [dismissedExportState, setDismissedExportState] = useState<ActionState | null>(null);
  const [createMemberState, createMemberAction, isCreatingMember] = useActionState(createMember, initialActionState);
  const [updateMemberState, updateMemberAction, isUpdatingMember] = useActionState(updateMember, initialActionState);
  const [deactivateMemberState, deactivateMemberAction, isDeactivatingMember] = useActionState(
    deactivateMember,
    initialActionState,
  );
  const [reactivateMemberState, reactivateMemberAction, isReactivatingMember] = useActionState(
    reactivateMember,
    initialActionState,
  );
  const [deleteMemberState, deleteMemberAction, isDeletingMember] = useActionState(deleteMemberPermanently, initialActionState);
  const [exportMembersState, exportMembersAction, isExportingMembers] = useActionState(
    exportMembersToGoogleSheet,
    initialActionState,
  );
  const { t, locale } = useLanguage();
  const canManageMembers = hasPermission(user.role, "members:write");
  const canManageRoles = hasPermission(user.role, "roles:manage");
  const canExportMembers = hasPermission(user.role, "members:write");
  const assignableRoleEntries = getAssignableRoleEntries(user.role);
  const isSoonjang = user.role === "staff";
  const visibleMembers = (showInactive ? members : members.filter((member) => member.status !== "inactive")).filter(
    (member) => !isMergedPlaceholderMember(member),
  );
  const duplicateMemberCandidates = useMemo(
    () => findPotentialDuplicateMembers(members.filter((member) => !isMergedPlaceholderMember(member))),
    [members],
  );
  const selectedMember = visibleMembers.find((member) => member.id === selectedMemberId) ?? null;
  const currentMember = members.find((member) => member.authUserId === user.id);
  const canManageSelectedMember = canManageMemberDetail({
    role: user.role,
    currentMember,
    target: selectedMember,
    groups,
  });
  const canManageSelectedMemberRole = canManageSelectedMember && canManageRoles;
  const canDeleteSelectedMember = selectedMember && canManageSelectedMember
    ? canDeleteMemberRole({ actorRole: user.role, targetRole: selectedMember.role })
    : false;
  const filteredMembers = useMemo(() => {
    return filterMembers(visibleMembers, { ...filters, participationDate: pacificCalendarToday() });
  }, [visibleMembers, filters]);
  const emptyMessage = filteredMembers.length === 0 ? (
    <div className="empty-table-state" role="status" lang={locale}>
      <strong>{t("uiNoMatch")}</strong>
      <span>{t("uiBroaden")}</span>
    </div>
  ) : null;
  const peopleCount = filteredMembers.filter(member => !isStatsExcludedMember(member)).length;
  const otherAccounts = filteredMembers.length - peopleCount;
  const activeDetailFilterCount = [filters.groupId, filters.role, filters.status, filters.account, filters.participation ?? "all"].filter(value => value !== "all").length;
  const hasActiveFilters =
    showInactive || filters.query !== "" ||
    filters.groupId !== "all" ||
    filters.role !== "all" ||
    filters.status !== "all" ||
    filters.account !== "all" || (filters.participation ?? "all") !== "all";
  const exportedSheetUrl =
    typeof exportMembersState.data?.spreadsheetUrl === "string" ? exportMembersState.data.spreadsheetUrl : "";

  const showSheetLinkModal = exportMembersState.ok && exportedSheetUrl && dismissedExportState !== exportMembersState;
  const closeSheetLinkModal = () => setDismissedExportState(exportMembersState);

  function updateFilters(nextFilters: Partial<MemberFilters>) {
    setRosterFilters(current => updateMemberRosterFilterState(current, { filters: nextFilters }));
  }

  function openMemberDetail(memberId: string) {
    setMemberDeleteOpen(false);
    setEditKind(null);
    setSelectedMemberId(memberId);
    setMemberDetailMessageMemberId(null);
  }

  function closeMemberDetail() {
    setSelectedMemberId("");
    setMemberDetailMessageMemberId(null);
  }

  return (
    <>
      <PageHeader eyebrow={t("uiMemberAdmin")} title={t("uiMembers")} user={user} compactActions>
        {canManageMembers ? <a className="secondary-button action-icon" href="#member-create" aria-label={t("viewAddMember")} title={t("viewAddMember")}><UserPlus size={20} aria-hidden="true" /></a> : null}
        {canExportMembers ? <ActionOptions label={t("memberSettings")} icon={<Settings2 size={20} aria-hidden="true" />}>
          <form action={exportMembersAction}>
            <button type="submit" disabled={isExportingMembers}><Download size={18} aria-hidden="true" />{t(isExportingMembers ? "memberExporting" : "memberExport")}</button>
          </form>
        </ActionOptions> : null}
      </PageHeader>
      <ActionMessage state={exportMembersState} />
      {showSheetLinkModal && exportedSheetUrl ? (
        <div className="confirm-modal-backdrop" role="presentation" onClick={closeSheetLinkModal}>
          <div
            aria-labelledby="sheet-export-title"
            aria-modal="true"
            className="confirm-modal sheet-link-modal"
            role="dialog"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="confirm-modal-copy">
              <span className="status-pill active">{t("uiExported")}</span>
              <h2 id="sheet-export-title">{t("uiCheckSheet")}</h2>
              <p>
                {t("uiExportHelp")}
              </p>
            </div>
            <div className="confirm-modal-actions">
              <button className="secondary-button" type="button" onClick={closeSheetLinkModal}>
                {t("uiCancel")}
              </button>
              <a
                className="primary-button"
                href={exportedSheetUrl}
                target="_blank"
                rel="noreferrer"
                onClick={closeSheetLinkModal}
              >
                {t("uiConfirm")}
              </a>
            </div>
          </div>
        </div>
      ) : null}
      <PageViews defaultView="member-list" views={[
        { id: "member-list", label: "viewRoster", aliases: ["member-filters"] },
        ...(canManageMembers ? [{ id: "member-create", label: "viewAddMember" as const, navigation: false }] : []),
        { id: "duplicate-candidates", label: "viewDuplicates" },
      ]}>

      <PageView view="member-create">
      <DisclosurePanel
        id="member-create"
        defaultOpen
        title={t("uiAddMember")}
        meta={canManageMembers ? t("uiEssentials") : t("uiAccessNeeded")}
      >
        <form action={createMemberAction} className="member-form" onReset={() => setCreateKind("member")}>
          <label>
            {t("uiKoreanName")}
            <input name="name" required placeholder={t("uiKoreanExample")} disabled={!canManageMembers} />
          </label>
          <label>
            {t("uiEnglishName")}
            <input name="englishName" placeholder={t("uiEnglishExample")} disabled={!canManageMembers} />
          </label>
          <label>
            {t("uiPhone")}
            <input name="phone" required={createKind !== "ministry"} placeholder="010-0000-0000" disabled={!canManageMembers} />
          </label>
          <label>
            {t("uiEmail")}
            <input name="email" type="email" placeholder="name@example.com" disabled={!canManageMembers} />
          </label>
          <label>
            {t("uiGroup")}
            <select name="groupId" disabled={!canManageMembers}>
              <option value="">{t("uiUnassigned")}</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("uiAddress")}
            <input name="address" placeholder={t("uiAddress")} disabled={!canManageMembers} />
          </label>
          <label>
            {t("uiCommunityRole")}
            <select name="communityLeaderRole" defaultValue="" disabled={!canManageMembers}>
              <option value="">{t("uiNone")}</option>
              {Object.entries(communityLeaderRoleLabels).map(([value, label]) => (
                <option key={value} value={value}>
                  {memberCategory(label, t)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("uiBaptism")}
            <BaptismStatusSelect value="" disabled={!canManageMembers} />
          </label>
          <label>
            {t("uiNote")}
            <input name="notes" placeholder={t("uiCareNote")} disabled={!canManageMembers} />
          </label>
          <label>
            {t("uiRole")}
            <select name="role" defaultValue="member" disabled={!canManageRoles}>
              {assignableRoleEntries.map(([role]) => (
                <option key={role} value={role}>
                  {t(roleViewLabels[role as Role])}
                </option>
              ))}
            </select>
            {!canManageRoles ? <input name="role" type="hidden" value="member" /> : null}
          </label>
          <label>
            {t("memberRosterStatus")}
            <select name="status" disabled={!canManageMembers}>
              <option value="active">{t("uiActive")}</option>
              <option value="new">{t("uiNewcomer")}</option>
              <option value="care">{t("uiCare")}</option>
            </select>
          </label>
          {canManageRoles ? (
            <AccountKindField onKindChange={setCreateKind} />
          ) : null}
          <div className="form-actions full-width">
            <ActionMessage state={createMemberState} />
            <button className="primary-button" type="submit" disabled={!canManageMembers || isCreatingMember}>
              {t("uiAdd")}
            </button>
          </div>
        </form>
      </DisclosurePanel>
      </PageView>

      <PageView view="member-list">
      <section className="panel filter-panel p2-directory-filters" id="member-filters">
        <label className="search-field member-filter-search" lang={locale}>
          <span>{t("viewMemberSearch")}</span>
          <Search className="directory-search-icon" size={18} aria-hidden="true" />
          <input
            type="search"
            placeholder={t("viewMemberSearchPlaceholder")}
            value={filters.query}
            onChange={(event) => updateFilters({ query: event.target.value })}
          />
        </label>
        {emptyMessage}
        <details className="member-extra-filters">
        <summary lang={locale}>{t("viewFilters")} {activeDetailFilterCount > 0 && <span>{activeDetailFilterCount}</span>}</summary>
        <div className="filter-grid" lang={locale}>
          <label>
            {t("uiGroup")}
            <select value={filters.groupId} onChange={(event) => updateFilters({ groupId: event.target.value })}>
              <option value="all">{t("viewMemberAll")}</option>
              <option value="unassigned">{t("uiUnassigned")}</option>
              {groups.map((group) => (
                <option key={group.id} value={group.id}>
                  {group.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("uiRole")}
            <select value={filters.role} onChange={(event) => updateFilters({ role: event.target.value as MemberFilters["role"] })}>
              <option value="all">{t("viewMemberAll")}</option>
              {Object.entries(roleLabels).map(([role]) => (
                <option key={role} value={role}>
                  {t(roleViewLabels[role as Role])}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("memberRosterStatus")}
            <select value={filters.status} onChange={(event) => updateFilters({ status: event.target.value as MemberFilters["status"] })}>
              <option value="all">{t("viewMemberAll")}</option>
              {Object.entries(statusLabels).map(([status, label]) => (
                <option key={status} value={status}>
                  {memberCategory(label, t)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("memberRosterAccount")}
            <select value={filters.account} onChange={(event) => updateFilters({ account: event.target.value as MemberFilters["account"] })}>
              <option value="all">{t("viewMemberAll")}</option>
              <option value="connected">{t("uiLinked")}</option>
              <option value="unconnected">{t("uiUnlinked")}</option>
              {canManageRoles && <optgroup label={t("uiAccountKind")}><AccountKindOptions /></optgroup>}
            </select>
          </label>
          {visibleMembers.some(member => member.participationHistory) && <label>{t("participationTitle")}
            <select value={filters.participation ?? "all"} onChange={event => updateFilters({ participation: event.target.value as MemberFilters["participation"] })}>
              <option value="all">{t("viewMemberAll")}</option>
              {participationKinds.map(kind => <option key={kind} value={kind}>{t(participationLabels[kind])}</option>)}
            </select>
          </label>}
          <button
            className="secondary-button"
            disabled={!hasActiveFilters}
            onClick={() => setRosterFilters(current => updateMemberRosterFilterState(current, { reset: true }))}
            type="button"
          >
            {t("uiResetFilters")}
          </button>
        </div>
        </details>
        <div className="p2-roster-actions" lang={locale}>
          <label className="toggle-field roster-inactive-filter"><input type="checkbox" checked={showInactive} onChange={(event) => {
            const showInactive = event.target.checked;
            setRosterFilters(current => updateMemberRosterFilterState(current, { showInactive }));
          }} />{t("memberIncludeInactive")}</label>
          {canManageRoles && <MemberBulkEdit members={filteredMembers} groups={groups} />}
        </div>
      </section>

      <section className="content-grid member-list-layout" data-empty={emptyMessage ? true : undefined}>
        <section className="panel wide" id="member-list">
        <div className="panel-heading roster-heading" lang={locale}>
          <h2>{t("viewRoster")} <span>
            {peopleCount > 0 || !otherAccounts ? peopleCount + (locale === "ko" ? "명" : "") : null}
            {otherAccounts > 0 && (peopleCount > 0 ? " + " : "") + otherAccounts +
              (locale === "ko" ? "계정" : otherAccounts === 1 ? " account" : " accounts")}
          </span></h2>
        </div>
        {emptyMessage ?? (
          <div className="table-wrap" data-return-scroll="members">
            <table className="member-list-table">
              <thead>
                <tr>
                  <th>{t("uiName")}</th>
                  <th className="member-directory-group">{t("uiGroup")}</th>
                  {!isSoonjang ? <th>{t("uiRole")}</th> : null}
                  {!isSoonjang ? <th>{t("memberRosterStatus")}</th> : null}
                  {!isSoonjang ? <th>{t("memberRosterAccount")}</th> : null}
                  {!isSoonjang ? <th className="member-directory-contact">{t("uiPhone")}</th> : null}
                  <th>{t("uiDetails")}</th>
                </tr>
              </thead>
              <tbody>
                {filteredMembers.map((member) => (
                  <tr
                    className={selectedMemberId === member.id ? "selected-row" : ""}
                    key={member.id}
                    onClick={() => openMemberDetail(member.id)}
                  >
                    <td>
                      <div className="member-identity"><MemberProfilePeek member={member} /><div className="member-name-cell">
                        <strong><MemberName id={member.id} name={member.displayName} /></strong>
                        {canManageRoles && getAccountKind(member.customFields) !== "member" && (
                          <small>{t(getAccountKind(member.customFields) === "ministry" ? "uiMinistryAccount" : "uiTestAccount")}</small>
                        )}
                        {member.participationHistory && participationKindAt(member, pacificCalendarToday()) !== "regular" && <small>{t(participationLabels[participationKindAt(member, pacificCalendarToday())])}</small>}
                        {member.groupName && <small className="member-directory-group-inline">{member.groupName}</small>}
                        <MemberMinistryLabels member={member} compact />
                      </div></div>
                    </td>
                    <td className="member-directory-group">{member.groupName}</td>
                    {!isSoonjang ? (
                      <td>
                        <span className="role-pill">{t(roleViewLabels[member.role])}</span>
                      </td>
                    ) : null}
                    {!isSoonjang ? (
                      <td>
                        <span className={`status-pill ${member.status === "active" ? "active" : ""}`}>
                          {memberCategory(statusLabels[member.status], t)}
                        </span>
                      </td>
                    ) : null}
                    {!isSoonjang ? (
                      <td>
                        <span className={`account-pill ${member.authUserId ? "connected" : ""}`}>
                          {member.authUserId ? t("uiLinked") : t("uiUnlinked")}
                        </span>
                      </td>
                    ) : null}
                    {!isSoonjang ? <td className="member-directory-contact">{member.phone}</td> : null}
                    <td>
                      <button
                        className="secondary-button table-action"
                        onClick={(event) => {
                          event.stopPropagation();
                          openMemberDetail(member.id);
                        }}
                        type="button"
                      >
                        {t("uiDetails")}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        </section>

        {selectedMember && (
          <ManagementDialog id="member-detail" panel="panel member-detail-modal open" backdrop="member-detail-backdrop"
            labelledBy="member-detail-title" onDismiss={closeMemberDetail}>
            <div className="panel-heading">
              <div>
                <h2 id="member-detail-title">{selectedMember.displayName}</h2>
                {!isSoonjang && <p className="meta">{t("memberRosterStatus")}: {memberCategory(statusLabels[selectedMember.status], t)} · {t("memberRosterAccount")}: {selectedMember.authUserId ? t("uiLinked") : t("uiUnlinked")}</p>}
              </div>
              <EditorCloseButton onClick={closeMemberDetail} />
            </div>
            <div className="member-detail-ministry-summary">
              <span className="field-note">{t("uiTeam")}</span>
              <MemberMinistryLabels member={selectedMember} showEmpty />
              {canManageRoles && (selectedMember.role !== "owner" || user.role === "owner") &&
                <Link className="secondary-button" href={`/members/${selectedMember.id}#custom-fields`}
                  onNavigate={() => remember(`/members/${selectedMember.id}`, { filters, showInactive })}>{t("wwAssignmentTitle")}</Link>}
              <MemberLastAttendance member={selectedMember} />
              <MemberAttendanceRates members={[selectedMember]} events={attendanceEvents} />
              {currentMember && <DeputyRoleControl key={selectedMember.id}
                me={{ id: currentMember.id, role: user.role, name: user.name }} member={selectedMember} groups={groups}/>}
            </div>
            <EditableForm canEdit={canManageSelectedMember} busy={isUpdatingMember || isDeletingMember}
              menuActions={canDeleteSelectedMember ? <button type="button" className="danger-text-button" onClick={() => {
                setMemberDeleteOpen(true);
                requestAnimationFrame(() => { deleteMemberForm.current?.scrollIntoView({ block: "nearest" }); deleteMemberForm.current?.querySelector<HTMLInputElement>('input[name="confirmName"]')?.focus(); });
              }}><Trash2 size={17} aria-hidden="true" />{t("editDeleteLabel")}</button> : null}
              action={updateMemberAction}
              className="management-form"
              key={selectedMember.id}
              onSubmit={() => setMemberDetailMessageMemberId(selectedMember.id)}
            >
              <input name="id" type="hidden" value={selectedMember.id} />
              <label>
                {t("uiKoreanName")}
                <input name="name" required defaultValue={selectedMember.name} disabled={!canManageSelectedMember} />
              </label>
              <label>
                {t("uiEnglishName")}
                <input
                  name="englishName"
                  defaultValue={typeof selectedMember.customFields.english_name === "string" ? selectedMember.customFields.english_name : ""}
                  disabled={!canManageSelectedMember}
                  placeholder={t("uiNameExample")}
                />
              </label>
              <label>
                {t("uiEmail")}
                <input name="email" type="email" defaultValue={selectedMember.email} disabled={!canManageSelectedMember} />
              </label>
              <label>
                {t("uiPhone")}
                <input name="phone" required={(editKind ?? getAccountKind(selectedMember.customFields)) !== "ministry"} defaultValue={selectedMember.phone} disabled={!canManageSelectedMember} />
              </label>
              <label>
                {t("uiGroup")}
                <select name="groupId" defaultValue={selectedMember.groupId ?? ""} disabled={!canManageSelectedMember}>
                  <option value="">{t("uiUnassigned")}</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("uiRole")}
                <select name="role" defaultValue={selectedMember.role} disabled={!canManageSelectedMemberRole}>
                  {assignableRoleEntries.map(([role]) => (
                    <option key={role} value={role}>
                      {t(roleViewLabels[role as Role])}
                    </option>
                  ))}
                </select>
                {!canManageSelectedMemberRole ? <input name="role" type="hidden" value={selectedMember.role} /> : null}
              </label>
              <label>
                {t("memberRosterStatus")}
                <select name="status" defaultValue={selectedMember.status} disabled={!canManageSelectedMember}>
                  <option value="active">{t("uiActive")}</option>
                  <option value="new">{t("uiNewcomer")}</option>
                  <option value="care">{t("uiCare")}</option>
                  <option value="inactive">{t("uiInactive")}</option>
                </select>
              </label>
              {canManageRoles ? (
                <AccountKindField fields={selectedMember.customFields} onKindChange={setEditKind} disabled={!canManageSelectedMemberRole} />
              ) : null}
              <label>
                {t("uiAddress")}
                <input name="address" defaultValue={selectedMember.address} disabled={!canManageSelectedMember} />
              </label>
              <label>
                {t("uiCommunityRole")}
                <select
                  name="communityLeaderRole"
                  defaultValue={getCommunityLeaderRole(selectedMember)}
                  disabled={!canManageSelectedMember}
                >
                  <option value="">{t("uiNone")}</option>
                  {Object.entries(communityLeaderRoleLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {memberCategory(label, t)}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                {t("uiBaptism")}
                <BaptismStatusSelect value={selectedMember.baptismStatus} disabled={!canManageSelectedMember} />
              </label>
              <label className="full-width">
                {t("uiCustomNote")}
                <textarea name="notes" defaultValue={selectedMember.notes} disabled={!canManageSelectedMember} />
              </label>
              <div className="form-actions member-detail-actions full-width">
                {memberDetailMessageMemberId === selectedMember.id ? <ActionMessage state={updateMemberState} /> : null}
                <button className="primary-button" type="submit" disabled={!canManageSelectedMember || isUpdatingMember}>
                  {t("uiSave")}
                </button>
              </div>
            </EditableForm>
            <form
              action={deactivateMemberAction}
              className="single-action-form member-detail-actions"
              onSubmit={() => setMemberDetailMessageMemberId(selectedMember.id)}
            >
              <input name="id" type="hidden" value={selectedMember.id} />
              {memberDetailMessageMemberId === selectedMember.id ? <ActionMessage state={deactivateMemberState} /> : null}
              <button
                className="danger-button"
                type="submit"
                disabled={!canManageSelectedMember || selectedMember.status === "inactive" || isDeactivatingMember}
              >
                {t("uiDeactivate")}
              </button>
            </form>
            {selectedMember.status === "inactive" ? (
              <form
                action={reactivateMemberAction}
                className="single-action-form member-detail-actions"
                onSubmit={() => setMemberDetailMessageMemberId(selectedMember.id)}
              >
                <input name="id" type="hidden" value={selectedMember.id} />
                {memberDetailMessageMemberId === selectedMember.id ? <ActionMessage state={reactivateMemberState} /> : null}
                <button className="primary-button" type="submit" disabled={!canManageSelectedMember || isReactivatingMember}>
                  {t("uiReactivate")}
                </button>
              </form>
            ) : null}
            {canDeleteSelectedMember && memberDeleteOpen ? (
              <form
                ref={deleteMemberForm}
                action={deleteMemberAction}
                className="danger-zone-form member-delete-zone"
                onSubmit={() => setMemberDetailMessageMemberId(selectedMember.id)}
              >
                <input name="id" type="hidden" value={selectedMember.id} />
                <div className="person-block">
                  <strong>{t("uiPermanentDelete")}</strong>
                  <span>{t("uiDeleteWarning")}</span>
                </div>
                <label>
                  {t("uiConfirmName")}
                  <input name="confirmName" placeholder={t("uiFullExample")} />
                </label>
                <div className="member-delete-actions">
                  {memberDetailMessageMemberId === selectedMember.id ? <ActionMessage state={deleteMemberState} /> : null}
                  <button className="danger-button" type="submit" disabled={!canDeleteSelectedMember || isDeletingMember}>
                    {t("uiDeleteForever")}
                  </button>
                </div>
              </form>
            ) : null}
          </ManagementDialog>
        )}
      </section>
      </PageView>

      <PageView view="duplicate-candidates">
      <DisclosurePanel id="duplicate-candidates" defaultOpen title={t("uiDuplicates")} meta={t("uiCandidates").replace("{count}", () => String(duplicateMemberCandidates.length))}>
        <div className="duplicate-list">
          {duplicateMemberCandidates.map((candidate) => {
            const linkedMember = candidate.members.find((member) => member.authUserId);
            const unlinkedMembers = candidate.members.filter((member) => !member.authUserId && member.status !== "inactive");
            return (
              <article className="duplicate-card" key={candidate.key}>
                <div className="panel-heading compact-heading">
                  <div>
                    <h3>{candidate.reasonLabel}</h3>
                    <p className="meta">{t("uiMatchHelp")}</p>
                  </div>
                  <span>{t("uiCountSuffix").replace("{count}", String(candidate.members.length))}</span>
                </div>
                <div className="duplicate-member-list">
                  {candidate.members.map((member) => (
                    <div className="detail-row" key={member.id}>
                      <div className="person-block">
                        <strong><MemberName id={member.id} name={member.displayName} /></strong>
                        <span>
                          {member.groupName} · {member.email || t("uiNoEmail")} · {member.phone}
                        </span>
                      </div>
                      <div className="row-actions">
                        <span className={`status-pill ${member.status === "active" ? "active" : ""}`}>
                          {memberCategory(statusLabels[member.status], t)}
                        </span>
                        <span className={`account-pill ${member.authUserId ? "connected" : ""}`}>
                          {member.authUserId ? t("uiLinked") : t("uiUnlinked")}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                {linkedMember && unlinkedMembers.length > 0 ? (
                  <div className="merge-action-list">
                    <Link className="primary-button table-action" href="/permissions#link-requests">
                      {t("uiCheckLinks")}
                    </Link>
                  </div>
                ) : (
                  <p className="meta">{t("uiManualLink")}</p>
                )}
              </article>
            );
          })}
          {duplicateMemberCandidates.length === 0 ? (
            <article className="care-item">
              <div className="person-block">
                <strong>{t("uiNoDuplicates")}</strong>
                <span>{t("uiDuplicateHelp")}</span>
              </div>
            </article>
          ) : null}
        </div>
      </DisclosurePanel>
      </PageView>
      </PageViews>

    </>
  );
}

function MemberMinistryLabels({
  member,
  compact = false,
  showEmpty = false,
}: {
  member: Member;
  compact?: boolean;
  showEmpty?: boolean;
}) {
  const { t } = useLanguage();
  const ministries = getMemberMinistryValues(member.customFields);

  if (ministries.length === 0) {
    return showEmpty ? <span className="member-ministry-empty">{t("uiNoTeam")}</span> : null;
  }

  return (
    <div className={`member-ministry-labels${compact ? " compact" : ""}`} aria-label={t("uiMinistryFor").replace("{name}", () => String(member.displayName))}>
      {ministries.map((ministry) => (
        <span className="member-ministry-label" key={ministry}>
          {memberCategory(ministry, t)}
        </span>
      ))}
    </div>
  );
}

export function GroupsPageContent({ user, members, groups, globalStats, attendanceEvents = [] }: AppDataProps) {
  const { t, locale } = useLanguage();
  const [groupDialog, setGroupDialog] = useState<"create" | "unassigned" | null>(null);
  const { restored, remember } = useListReturn<{ groupId: string | null; weeks: number; detail: boolean }>(user.id + ":" + user.role, "groups");
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(restored?.groupId ?? null);
  const [weeks, setWeeks] = useState(restored?.weeks ?? 4);
  const canManageGroups = hasPermission(user.role, "groups:write");
  const canDeleteGroups = canUseDeleteActions(user.role);
  const currentMember = members.find((member) => member.authUserId === user.id) ?? members.find((member) => member.email === user.email);
  const isMemberView = user.role === "member";
  const visibleGroups = isMemberView
    ? groups.filter((group) => currentMember?.groupId && group.id === currentMember.groupId)
    : groups;
  const [groupPendingDelete, setGroupPendingDelete] = useState<Group | null>(null);
  const [groupMembersModal, setGroupMembersModal] = useState<Group | null>(null);
  const [lastUpdatedGroupId, setLastUpdatedGroupId] = useState<string | null>(null);
  const [lastRenamedGroupId, setLastRenamedGroupId] = useState<string | null>(null);
  const [lastDeletedGroupId, setLastDeletedGroupId] = useState<string | null>(null);
  const [createGroupState, createGroupAction, isCreatingGroup] = useActionState(async (state: ActionState, formData: FormData) => {
    const result = await createGroup(state, formData);
    if (result.ok) setGroupDialog(null);
    return result;
  }, initialActionState);
  const [updateGroupState, updateGroupAction, isUpdatingGroup] = useActionState(updateGroup, initialActionState);
  const [renameGroupState, renameGroupAction, isRenamingGroup] = useActionState(renameGroup, initialActionState);
  const [deleteGroupState, deleteGroupAction, isDeletingGroup] = useActionState(deleteGroup, initialActionState);
  const activeMembers = members
    .filter((member) => member.status !== "inactive" && !isMergedPlaceholderMember(member))
    .filter((member) => !isMemberView || (currentMember?.groupId ? member.groupId === currentMember.groupId : member.id === currentMember?.id));
  const people = activeMembers.filter(member => !isStatsExcludedMember(member));
  const unassignedMembers = people.filter((member) => !member.groupId);
  const assignedMembers = people.filter((member) => member.groupId);
  const groupStats = isMemberView ? undefined : globalStats?.groupPage;
  const groupLeaderOptions = [...activeMembers].sort((a, b) => a.name.localeCompare(b.name));
  const selectedGroup = visibleGroups.find((group) => group.id === selectedGroupId)
    ?? (user.role === "staff" && currentMember ? visibleGroups.find(group => group.leaderMemberId === currentMember.id) : undefined)
    ?? visibleGroups.find((group) => group.id === currentMember?.groupId)
    ?? visibleGroups[0];
  const memberCounts = new Map<string, number>();
  for (const member of assignedMembers) {
    if (member.groupId) memberCounts.set(member.groupId, (memberCounts.get(member.groupId) ?? 0) + 1);
  }
  for (const group of groupStats?.groups ?? []) {
    memberCounts.set(group.id, group.memberCount);
  }
  const canCheck = Boolean(user.individualAccess?.includes("attendanceCheck")) ||
    (hasPermission(user.role, "attendance:write") && (
      (user.role !== "staff" && user.role !== "assistant") ||
      selectedGroup?.id === currentMember?.groupId ||
      (user.role === "staff" && !!currentMember && selectedGroup?.leaderMemberId === currentMember.id)
    ));
  function rememberGroupDetail(href: string) {
    remember(href, { groupId: selectedGroup?.id ?? null, weeks, detail: location.hash === "#group-detail" || (!location.hash && (user.role === "staff" || user.role === "assistant")) });
  }
  function formatMemberCount(count: number) {
    return locale === "ko" ? `${count}명` : `${count} ${t(count === 1 ? "groupTabsMember" : "groupTabsMembers")}`;
  }

  return (
    <>
      <header className="topbar group-roster-header" lang={locale}>
        <h1>{t("groupSectionTitle")}<TitleHelp /></h1>
        {(canManageGroups || user.role === "staff") && <Link href="/groups/years" prefetch={false} className="group-years-link">
          {locale === "ko" ? "연도별 편성" : "Plan groups"}
        </Link>}
        {canManageGroups && (
          <IconAction label={t("groupSectionAdd")} aria-haspopup="dialog" onClick={() => setGroupDialog("create")}>
            <Plus size={20} aria-hidden />
          </IconAction>
        )}
      </header>
      {currentMember?.groupId && visibleGroups.some(group => group.id === currentMember.groupId) && <div className="p2-own-group" lang={locale}>
        <span>{t("mxMyGroup")}</span>
        <a href="#group-detail" onClick={() => setSelectedGroupId(currentMember.groupId!)}>{visibleGroups.find(group => group.id === currentMember.groupId)?.name}<ChevronRight size={16} aria-hidden /></a>
      </div>}
      {selectedGroup ? (
        <GroupWorkspace
          groups={visibleGroups}
          members={groupLeaderOptions.filter(member => !isStatsExcludedMember(member))}
          events={attendanceEvents}
          totals={groupStats}
          counts={memberCounts}
          selected={selectedGroup}
          select={setSelectedGroupId}
          unassigned={isMemberView ? undefined : () => setGroupDialog("unassigned")}
          startInGroup={restored?.detail ?? (user.role === "staff" || user.role === "assistant")}
          weeks={weeks} setWeeks={setWeeks} onMemberNavigate={rememberGroupDetail}
          canCheck={canCheck}
          picker={
            <div className="group-roster-controls">
              <select aria-label={t("groupSectionSelect")} onChange={(event) => setSelectedGroupId(event.target.value)} value={selectedGroup.id}>
                {visibleGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name} · {formatMemberCount(memberCounts.get(group.id) ?? 0)}
                  </option>
                ))}
              </select>
              {(canManageGroups || canDeleteGroups) && (
                <IconAction label={t("groupManage")} aria-haspopup="dialog" onClick={() => setGroupMembersModal(selectedGroup)}>
                  <Pencil size={18} aria-hidden />
                </IconAction>
              )}
            </div>
          }
        />
      ) : <p className="meta">{t("groupTabsEmpty")}</p>}
      {createGroupState.ok ? <ActionMessage state={createGroupState} /> : null}
      <ActionMessage state={deleteGroupState} />

      {groupDialog === "create" && canManageGroups ? (
        <PageActionDialog title={t("groupSectionAdd")} pending={isCreatingGroup} onClose={() => setGroupDialog(null)}>
          <form action={createGroupAction} className="member-form group-create-form">
            <label>
              {t("groupSectionName")}
              <input name="name" required autoFocus />
            </label>
            <label>
              {t("groupTabsLeader")}
              <select name="leaderMemberId">
                <option value="">{t("groupTabsUnassigned")}</option>
                {groupLeaderOptions.map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.displayName} · {member.groupName}
                  </option>
                ))}
              </select>
            </label>
            <div className="form-actions">
              {!createGroupState.ok ? <ActionMessage state={createGroupState} /> : null}
              <button className="primary-button" type="submit" disabled={isCreatingGroup}>
                {t("groupSectionAdd")}
              </button>
            </div>
          </form>
        </PageActionDialog>
      ) : null}

      {groupMembersModal ? (
        <GroupMembersModal
          key={groupMembersModal.id}
          groups={groups}
          bulkMembers={members.filter((member) => !isMergedPlaceholderMember(member) && (member.groupId === groupMembersModal.id || member.id === groups.find((item) => item.id === groupMembersModal.id)?.leaderMemberId))}
          canDeleteGroups={canDeleteGroups}
          canManageGroups={canManageGroups}
          deleteGroupState={deleteGroupState}
          group={groups.find((item) => item.id === groupMembersModal.id) ?? groupMembersModal}
          groupLeaderOptions={groupLeaderOptions}
          isDeletingGroup={isDeletingGroup}
          isRenamingGroup={isRenamingGroup}
          isUpdatingGroup={isUpdatingGroup}
          lastDeletedGroupId={lastDeletedGroupId}
          lastRenamedGroupId={lastRenamedGroupId}
          lastUpdatedGroupId={lastUpdatedGroupId}
          members={activeMembers.filter((member) => member.groupId === groupMembersModal.id)}
          onClose={() => setGroupMembersModal(null)}
          onMemberNavigate={rememberGroupDetail}
          renameGroupAction={renameGroupAction}
          renameGroupState={renameGroupState}
          setGroupPendingDelete={setGroupPendingDelete}
          setLastRenamedGroupId={setLastRenamedGroupId}
          setLastUpdatedGroupId={setLastUpdatedGroupId}
          updateGroupAction={updateGroupAction}
          updateGroupState={updateGroupState}
        />
      ) : null}
      {groupPendingDelete ? (
        <div
          className="confirm-modal-backdrop"
          role="presentation"
          onClick={() => setGroupPendingDelete(null)}
        >
          <div
            aria-labelledby="group-delete-title"
            aria-modal="true"
            className="confirm-modal"
            role="dialog"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="confirm-modal-copy">
              <span className="status-pill inactive">{t("uiConfirmDelete")}</span>
              <h2 id="group-delete-title">{t("uiDeleteQuestion")}</h2>
              <p>
                <strong>{groupPendingDelete.name}</strong> {t("uiDeleteHelp")}
              </p>
            </div>
            <div className="confirm-modal-actions">
              <button className="secondary-button" type="button" onClick={() => setGroupPendingDelete(null)}>
                {t("uiCancel")}
              </button>
              <form
                action={deleteGroupAction}
                onSubmit={() => {
                  setLastDeletedGroupId(groupPendingDelete.id);
                  setGroupPendingDelete(null);
                }}
              >
                <input name="id" type="hidden" value={groupPendingDelete.id} />
                <button className="danger-button" type="submit" disabled={!canDeleteGroups || isDeletingGroup}>
                  {t("uiDelete")}
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
      {groupDialog === "unassigned" && !isMemberView ? (
        <PageActionDialog title={t("groupTabsUnassigned")} onClose={() => setGroupDialog(null)}>
          {unassignedMembers.length === 0 ? <p className="meta">{t("groupSectionNoUnassigned")}</p> : null}
          <div className="group-member-list">
            {unassignedMembers.map((member) => (
              <Link className="member-chip" href={`/members/${member.id}?from=groups`} onNavigate={() => rememberGroupDetail(`/members/${member.id}`)} key={member.id}>
                <MemberName inline id={member.id} name={member.displayName} />
              </Link>
            ))}
          </div>
        </PageActionDialog>
      ) : null}
    </>
  );
}


export function LinksPageContent({ user, importantLinks = [], delegated = false }: { delegated?: boolean; user: Pick<AppUser, "role"> | null; importantLinks?: PublicLink[] }) {
  const { t, locale } = useLanguage();
  const [showCreateLink, setShowCreateLink] = useState(false);
  const canCreateLinks = Boolean(user && (delegated || hasPermission(user.role, "links:write")));
  const canDeleteLinks = Boolean(user && delegated) || user?.role === "owner" || user?.role === "admin";
  const [createLinkState, createLinkAction, isCreatingLink] = useActionState(async (state: ActionState, formData: FormData) => {
    const result = await createImportantLink(state, formData);
    if (result.ok) setShowCreateLink(false);
    return result;
  }, initialActionState);
  const [deleteLinkState, deleteLinkAction, isDeletingLink] = useActionState(deleteImportantLink, initialActionState);

  return (
    <section className="resource-page" lang={locale}>
      <CollectionHeading links title={t("homeLinks")}>
        {canCreateLinks ? (
          <button aria-haspopup="dialog" className="secondary-button action-icon" onClick={() => setShowCreateLink(true)} type="button" aria-label={t("linksAdd")} title={t("linksAdd")}>
            <Plus size={20} aria-hidden="true" />
          </button>
        ) : null}
      </CollectionHeading>

      <section className="resource-list" id="link-list" aria-label={t("homeLinks")}>
        {importantLinks.map((link) => {
          const Icon = linkIcons[link.iconKey] || Link2;
          return <article className="resource-row" key={link.id}>
            <a href={link.url} target="_blank" rel="noopener noreferrer" aria-label={`${link.title} · ${t("linksOpen")}`}>
              <span className="resource-symbol" data-tone={link.iconKey === "website" ? "blue" : link.iconKey === "youtube" ? "rose" : link.iconKey === "instagram" ? "iris" : "gold"}>
                <Icon size={21} aria-hidden="true" />
              </span>
              <span className="resource-body">
                <strong>{link.title}</strong>
                <small>{link.description || getHostname(link.url)}</small>
              </span>
              <ArrowUpRight className="resource-external" size={16} aria-hidden />
            </a>
            <ResourceCopy key={link.url} title={link.title} url={link.url} />
            {canDeleteLinks ? (
              <form action={deleteLinkAction} className="resource-delete" onSubmit={(event) => { if (!window.confirm(t("linksDeleteConfirm"))) event.preventDefault(); }}>
                <input name="id" type="hidden" value={link.id} />
                <button className="icon-button" type="submit" disabled={isDeletingLink} aria-label={`${link.title} · ${t("linksDelete")}`} title={t("linksDelete")}>
                  <Trash2 size={18} aria-hidden="true" />
                </button>
              </form>
            ) : null}
          </article>;
        })}
        {importantLinks.length === 0 ? (
          <article className="empty-state">
            <strong>{t("linksEmpty")}</strong>
            {canCreateLinks ? <span>{t("linksFirst")}</span> : null}
          </article>
        ) : null}
      </section>
      <ActionMessage state={deleteLinkState} />

      {createLinkState.ok ? <ActionMessage state={createLinkState} /> : null}
      {canCreateLinks && showCreateLink ? (
        <PageActionDialog title={t("linksAdd")} pending={isCreatingLink} onClose={() => setShowCreateLink(false)}>
          <form action={createLinkAction} className="member-form link-form">
            <label>
              {t("linksName")}
              <input name="title" placeholder={t("linksNamePlaceholder")} required />
            </label>
            <label>
              URL
              <input name="url" type="url" placeholder="https://example.com" required />
            </label>
            <label className="full-width">
              {t("linksDescription")}
              <input name="description" placeholder={t("linksDescriptionPlaceholder")} />
            </label>
            <div className="form-actions full-width">
              <button className="primary-button" type="submit" disabled={isCreatingLink}>
                {t(isCreatingLink ? "linksAdding" : "linksAdd")}
              </button>
            </div>
          </form>
          {!createLinkState.ok ? <ActionMessage state={createLinkState} /> : null}
        </PageActionDialog>
      ) : null}
    </section>
  );
}

const newFamilyStatusLabels: Record<NewFamilyApplicant["status"], MessageKey> = {
  new: "newFamilyStateNew",
  contacted: "newFamilyStateContacted",
  week_1: "newFamilyStateWeek1",
  week_2: "newFamilyStateWeek2",
  week_3: "newFamilyStateWeek3",
  completed: "newFamilyStateCompleted",
  archived: "newFamilyStateArchived",
};

const newFamilyStatusOrder: NewFamilyApplicant["status"][] = [
  "new",
  "contacted",
  "week_1",
  "week_2",
  "week_3",
  "completed",
  "archived",
];

type NewFamilySort = "latest" | "oldest" | "name" | "status";

const newFamilySortLabels: Record<NewFamilySort, MessageKey> = {
  latest: "newFamilySortLatest",
  oldest: "newFamilySortOldest",
  name: "newFamilySortName",
  status: "newFamilySortStatus",
};

const newFamilySubmittedDateKeys = ["신청일", "신청 일", "신청일자", "신청 일자", "등록 일자", "등록일", "방문일", "첫 방문일"];
const newFamilyBirthdateKeys = ["생년월일", "생년 월일", "생일", "birthdate", "birthday"];
const newFamilyGenderKeys = ["성별", "gender"];
const newFamilyResidenceKeys = ["거주 지역", "거주지역", "주소", "address", "location"];
const newFamilyBaptismKeys = ["세례 유무", "교회 경험", "교회경험", "세례/등록", "baptismStatus"];
const newFamilyFirstVisitKeys = ["첫 방문일", "첫방문일", "방문일자", "방문 일자", "방문일"];
const newFamilyVisitPurposeKeys = ["방문 목적", "방문목적", "목적"];
const newFamilyVisitPathKeys = ["방문 경위", "방문경위", "경위"];
const newFamilyReferrerKeys = ["지인 이름", "지인이름", "소개자", "추천인"];
const newFamilyLanguageKeys = ["사용 언어", "사용언어", "언어"];
const newFamilyPrivacyConsentKeys = ["개인정보 수집동의", "개인정보 수집 동의", "개인정보동의"];
const newFamilyRideNeededKeys = ["라이드 필요여부", "라이드 필요 여부", "라이드"];

function getNewFamilyTimestamp(applicant: NewFamilyApplicant) {
  return new Date(applicant.submittedAt ?? applicant.createdAt ?? applicant.updatedAt).getTime() || 0;
}

function getNewFamilySubmittedDateLabel(applicant: NewFamilyApplicant, locale: "en" | "ko", formatter?: Intl.DateTimeFormat) {
  if (applicant.submittedAt) {
    const date = new Date(applicant.submittedAt);
    if (Number.isFinite(date.getTime())) return formatter ? formatter.format(date) : formatShortDateTime(applicant.submittedAt, locale);
  }
  return getNewFamilySourceValue(applicant, newFamilySubmittedDateKeys);
}

function getNewFamilySourceValue(applicant: NewFamilyApplicant, keys: string[]) {
  return readNewFamilyField(applicant.sourceData, keys);
}

function getNewFamilyGender(applicant: NewFamilyApplicant) {
  const gender = getNewFamilySourceValue(applicant, newFamilyGenderKeys).toLowerCase();
  if (gender === "남") return "남";
  if (gender === "여") return "여";
  return "미입력";
}

function getNewFamilyAgeBand(applicant: NewFamilyApplicant) {
  const rawAge = getNewFamilyAge(applicant.sourceData);
  const age = Number.parseInt(rawAge, 10);
  if (!Number.isFinite(age)) return "미입력";
  if (age < 20) return "10대";
  if (age < 30) return "20대";
  if (age < 40) return "30대";
  return "40대+";
}

function normalizeNewFamilyBaptismLabel(value: string) {
  const normalized = value.replace(/\([^)]*\)/g, "").trim();
  if (!normalized) return "미입력";
  if (normalized.includes("유아")) return "유아세례";
  if (normalized.includes("입교") || normalized === "세례") return "세례/입교";
  if (normalized.includes("받지") || normalized.includes("X")) return "세례받지 않음";
  if (normalized.includes("처음")) return "교회 처음";
  return normalized;
}

const newFamilyCategoryNames = new Map([
  ["남", "Male"], ["여", "Female"], ["미입력", "Not provided"], ["미배정", "Unassigned"],
  ["10대", "Under 20"], ["20대", "20s"], ["30대", "30s"], ["40대+", "40+"],
  ["유아세례", "Infant baptism"], ["세례/입교", "Baptism or confirmation"],
  ["교회 처음", "New to church"], ["세례받지 않음", "Not baptized"],
]);

function formatNewFamilyBreakdownLabel(value: string, en: boolean) {
  const normalized = value.replace(/\([^)]*\)/g, "").trim();
  return en ? newFamilyCategoryNames.get(normalized) ?? normalized : normalized || "미입력";
}

function buildNewFamilyBreakdown<T extends string>(
  applicants: NewFamilyApplicant[],
  getLabel: (applicant: NewFamilyApplicant) => T,
  preferredOrder: T[] = [],
) {
  const counts = new Map<T, number>();
  for (const applicant of applicants) {
    const label = getLabel(applicant);
    counts.set(label, (counts.get(label) ?? 0) + 1);
  }

  return [...counts.entries()]
    .sort(([firstLabel, firstCount], [secondLabel, secondCount]) => {
      const firstIndex = preferredOrder.indexOf(firstLabel);
      const secondIndex = preferredOrder.indexOf(secondLabel);
      if (firstIndex !== -1 || secondIndex !== -1) {
        return (firstIndex === -1 ? 999 : firstIndex) - (secondIndex === -1 ? 999 : secondIndex);
      }
      return secondCount - firstCount || firstLabel.localeCompare(secondLabel, "ko");
    })
    .map(([label, count]) => ({ label, count }));
}

function normalizeNewFamilyGroupName(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function getNewFamilyExpectedGroup(applicant: NewFamilyApplicant) {
  return applicant.expectedGroup.trim() || applicant.groupInterest.trim() || getNewFamilySourceValue(applicant, ["예정 순", "희망순", "관심 순", "관심순", "순"]);
}

function NewFamilyApplicantDetails({ applicant, expectedGroup }: { applicant: NewFamilyApplicant; expectedGroup: string }) {
  const { t, locale } = useLanguage();
  const fields: [MessageKey, string][] = [
    ["newFamilyPhone", applicant.phone],
    ["newFamilyGroup", expectedGroup],
    ["newFamilyGender", getNewFamilySourceValue(applicant, newFamilyGenderKeys)],
    ["newFamilyBirthdate", getNewFamilySourceValue(applicant, newFamilyBirthdateKeys)],
    ["newFamilyAge", getNewFamilyAge(applicant.sourceData)],
    ["newFamilyEmail", applicant.email],
    ["newFamilyResidence", getNewFamilySourceValue(applicant, newFamilyResidenceKeys)],
    ["newFamilyFirstVisit", getNewFamilySourceValue(applicant, newFamilyFirstVisitKeys)],
    ["newFamilyBaptism", getNewFamilySourceValue(applicant, newFamilyBaptismKeys)],
    ["newFamilyAssignee", getNewFamilySourceValue(applicant, ["담당자", "assignee", "owner"])],
    ["newFamilyVisitPurpose", getNewFamilySourceValue(applicant, newFamilyVisitPurposeKeys)],
    ["newFamilyVisitPath", getNewFamilySourceValue(applicant, newFamilyVisitPathKeys)],
    ["newFamilyReferrer", getNewFamilySourceValue(applicant, newFamilyReferrerKeys)],
    ["newFamilyLanguage", getNewFamilySourceValue(applicant, newFamilyLanguageKeys)],
    ["newFamilyConsent", getNewFamilySourceValue(applicant, newFamilyPrivacyConsentKeys)],
    ["newFamilyRide", getNewFamilySourceValue(applicant, newFamilyRideNeededKeys)],
    ["newFamilyWeekTwoDate", getNewFamilySourceValue(applicant, ["2주차 출석일"])],
    ["newFamilyWeekThreeDate", getNewFamilySourceValue(applicant, ["3주차 출석일"])],
    ["newFamilyCompletionDate", getNewFamilySourceValue(applicant, ["수료 예정일"])],
    ["newFamilyNote", getNewFamilySourceValue(applicant, ["비고", "note", "memo"]) || applicant.memo],
  ];
  return (
    <dl className="new-family-detail-list" lang={locale}>
      <div>
        <dt>{t("newFamilyStatus")}</dt>
        <dd><span className={`status-pill new-family-status ${applicant.status}`}>{t(newFamilyStatusLabels[applicant.status])}</span></dd>
      </div>
      {fields.filter(([, value]) => value.trim()).map(([label, value]) => (
        <div key={label}>
          <dt>{t(label)}</dt>
          <dd>{value.trim()}</dd>
        </div>
      ))}
    </dl>
  );
}

export function NewFamilyPageContent({ user, groups, newFamilyApplicants = [], graduationFixture = false }: Pick<AppDataProps, "user" | "newFamilyApplicants"> & { groups: Pick<Group, "id" | "name">[]; graduationFixture?: boolean }) {
  const { t, locale } = useLanguage();
  const en = locale === "en";
  const stages = useRef<HTMLElement>(null);
  const canReadNewFamily = hasPermission(user.role, "new-family:read") || Boolean(user.individualAccess?.includes("newFamily"));
  const canManageNewFamily = hasPermission(user.role, "new-family:write") || Boolean(user.individualAccess?.includes("newFamily"));
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<NewFamilyApplicant["status"] | "all">("all");
  const [sortBy, setSortBy] = useState<NewFamilySort>("latest");
  const [page, setPage] = useState(0);
  const [selectedApplicantId, setSelectedApplicantId] = useState<string | null>(null);
  const [statusDraft, setStatusDraft] = useState<{ source: string; value: NewFamilyApplicant["status"]; group: string; memo: string }>({ source: "", value: "new", group: "", memo: "" });
  const [groupDraft, setGroupDraft] = useState({ source: "", value: "" });
  const [syncState, syncAction, isSyncing] = useActionState(syncNewFamilyApplicants, initialActionState);
  const update = useRecoverableFormAction(updateNewFamilyApplicant, en);
  const updateAction = update.action;
  const convert = useRecoverableFormAction(convertNewFamilyApplicantToMember, en);
  const assign = useRecoverableFormAction(assignRegisteredNewFamilyGroup, en);
  const isUpdating = update.pending;
  const isConverting = convert.pending;
  const normalizedQuery = query.trim().toLowerCase();
  const visibleApplicants = [...newFamilyApplicants]
    .filter((applicant) => {
      if (statusFilter !== "all" && applicant.status !== statusFilter) return false;
      if (!normalizedQuery) return true;
      return [applicant.name, applicant.email, applicant.phone, getNewFamilyExpectedGroup(applicant), applicant.memo]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(normalizedQuery));
    })
    .sort((first, second) => {
      if (sortBy === "oldest") return getNewFamilyTimestamp(first) - getNewFamilyTimestamp(second);
      if (sortBy === "name") return first.name.localeCompare(second.name, "ko");
      if (sortBy === "status") {
        return newFamilyStatusOrder.indexOf(first.status) - newFamilyStatusOrder.indexOf(second.status);
      }
      return getNewFamilyTimestamp(second) - getNewFamilyTimestamp(first);
    });
  const pageSize = 8;
  const pageCount = Math.max(1, Math.ceil(visibleApplicants.length / pageSize));
  const currentPage = Math.min(page, pageCount - 1);
  const showGroups = visibleApplicants.some(getNewFamilyExpectedGroup);
  const showPhones = visibleApplicants.some((applicant) => applicant.phone.trim());
  const pageApplicants = visibleApplicants.slice(currentPage * pageSize, (currentPage + 1) * pageSize);
  const listDate = new Intl.DateTimeFormat(locale, { month: "short", day: "numeric", timeZone: "America/Los_Angeles" });
  function filterByStatus(status: typeof statusFilter) {
    setStatusFilter(status);
    setPage(0);
    const strip = stages.current;
    const chip = strip?.querySelector<HTMLElement>(`[data-stage="${status}"]`);
    if (strip && chip && strip.scrollWidth > strip.clientWidth) {
      const { left, right } = chip.getBoundingClientRect();
      const bounds = strip.getBoundingClientRect();
      strip.scrollLeft += Math.min(0, left - bounds.left) + Math.max(0, right - bounds.right);
    }
  }
  const selectedApplicant = visibleApplicants.find((applicant) => applicant.id === selectedApplicantId) ?? null;
  const selectedSubmittedDate = selectedApplicant ? getNewFamilySubmittedDateLabel(selectedApplicant, locale) : "";
  const statusDraftSource = selectedApplicant ? JSON.stringify([selectedApplicant.id, selectedApplicant.status, selectedApplicant.expectedGroup, selectedApplicant.memo]) : "";
  const selectedDraft = statusDraft.source === statusDraftSource ? statusDraft : {
    source: statusDraftSource, value: selectedApplicant?.status ?? "new" as const,
    group: selectedApplicant?.expectedGroup ?? "", memo: selectedApplicant?.memo ?? "",
  };
  const selectedStatusDraft = selectedDraft.value;
  if (statusDraft.source !== statusDraftSource) setStatusDraft(selectedDraft);
  const statusCounts = newFamilyStatusOrder.reduce(
    (counts, status) => ({
      ...counts,
      [status]: newFamilyApplicants.filter((applicant) => applicant.status === status).length,
    }),
    {} as Record<NewFamilyApplicant["status"], number>,
  );
  const activeCount = newFamilyApplicants.filter((applicant) => applicant.status !== "completed" && applicant.status !== "archived").length;
  const readyCount = newFamilyApplicants.filter((applicant) => applicant.status === "week_3").length;
  const completedCount = newFamilyApplicants.filter((applicant) => applicant.status === "completed").length;
  const genderBreakdown = buildNewFamilyBreakdown(newFamilyApplicants, getNewFamilyGender, ["남", "여", "미입력"]);
  const ageBreakdown = buildNewFamilyBreakdown(newFamilyApplicants, getNewFamilyAgeBand, ["10대", "20대", "30대", "40대+", "미입력"]);
  const baptismBreakdown = buildNewFamilyBreakdown(
    newFamilyApplicants,
    (applicant) => normalizeNewFamilyBaptismLabel(getNewFamilySourceValue(applicant, newFamilyBaptismKeys)),
    ["세례/입교", "유아세례", "교회 처음", "세례받지 않음", "미입력"],
  );
  const assigneeBreakdown = buildNewFamilyBreakdown(
    newFamilyApplicants,
    (applicant) => getNewFamilySourceValue(applicant, ["담당자", "assignee", "owner"]) || "미배정",
  ).slice(0, 6);
  const latestSync = newFamilyApplicants
    .map((applicant) => applicant.lastSyncedAt)
    .sort()
    .at(-1);
  const selectedExpectedGroup = selectedApplicant ? getNewFamilyExpectedGroup(selectedApplicant) : "";
  const selectedManualExpectedGroup = selectedApplicant?.expectedGroup ?? "";
  const selectedManualExpectedGroupIsExisting =
    Boolean(selectedManualExpectedGroup) &&
    groups.some((group) => normalizeNewFamilyGroupName(group.name) === normalizeNewFamilyGroupName(selectedManualExpectedGroup));
  const defaultConvertGroupId =
    groups.find((group) => normalizeNewFamilyGroupName(group.name) === normalizeNewFamilyGroupName(selectedExpectedGroup))?.id ?? "";
  const shouldGuideToMemberCreation = canManageNewFamily && selectedApplicant && selectedStatusDraft === "completed" && !selectedApplicant.convertedMemberId;
  const groupDraftSource = selectedApplicant ? `${selectedApplicant.id}:${defaultConvertGroupId}:${selectedApplicant.convertedMemberId ?? ""}:${selectedApplicant.registeredMember?.groupId ?? ""}` : "";
  const chosenGroup = groupDraft.source === groupDraftSource ? groupDraft.value : defaultConvertGroupId;
  if (groupDraft.source !== groupDraftSource) setGroupDraft({ source: groupDraftSource, value: chosenGroup });
  const chooseGroup = (value: string) => setGroupDraft({ source: groupDraftSource, value });
  const editingDirty = Boolean(selectedApplicant && (selectedDraft.value !== selectedApplicant.status ||
    selectedDraft.group !== selectedApplicant.expectedGroup || selectedDraft.memo !== selectedApplicant.memo ||
    ((!selectedApplicant.convertedMemberId || registeredNewFamilyAssignmentState(selectedApplicant) === "eligible") && chosenGroup !== defaultConvertGroupId)));
  const writing = isUpdating || isConverting || assign.pending;
  useUnsavedDraftGuard(editingDirty || writing, t("uiLeave"));
  function closeApplicant() {
    if (writing) return;
    if (editingDirty && !window.confirm(t("uiLeave"))) return;
    update.clearFeedback();
    convert.clearFeedback();
    assign.clearFeedback();
    setSelectedApplicantId(null);
  }

  if (!canReadNewFamily) {
    return (
      <>
        <PageHeader eyebrow={t("newFamilyManagement")} title={t("newcomers")} user={user} />
        <section className="panel empty-state">
          <strong>{t("newFamilyAccessRequired")}</strong>
          <span>{t("newFamilyAccessHelp")}</span>
        </section>
      </>
    );
  }

  return (
    <>
      <PageHeader eyebrow={t("newFamilyManagement")} title={t("newcomers")} user={user} compactActions>
        <span className="status-pill new-family-header-pill">{activeCount}{t("newFamilyActiveSuffix")}</span>
        {canManageNewFamily ? <form action={syncAction} className="header-action-form"><IconAction type="submit" label={t(isSyncing ? "memberSyncing" : "memberSync")} disabled={isSyncing}><RefreshCw size={20} aria-hidden="true" className={isSyncing ? "profile-spin" : undefined} /></IconAction></form> : null}
      </PageHeader>
      <ActionMessage state={syncState} />

      <PageViews defaultView="new-family-roster" views={[
        { id: "new-family-roster", label: "uiFamilyRoster" },
        ...(canManageNewFamily ? [{ id: "new-family-graduates", label: "viewGraduates" as const }] : []),
        { id: "new-family-insights", label: "viewStatistics" },
        { id: "new-family-sync", label: "viewSync", navigation: false },
      ]}>

      {canManageNewFamily && <PageView view="new-family-graduates" activeOnly retainAfterVisit><NewFamilyGraduates applicants={newFamilyApplicants} fixture={graduationFixture} /></PageView>}
      <PageView view="new-family-insights">
      <section className="new-family-metrics" aria-label={en ? "Application summary" : "새가족 신청 요약"}>
        <article className="metric-card">
          <span>{en ? "Applications" : "전체 신청"}</span>
          <strong>{newFamilyApplicants.length}</strong>
          <small>{en ? "From Google Sheets" : "Sheet 동기화 기준"}</small>
        </article>
        <article className="metric-card">
          <span>{en ? "In progress" : "진행 중"}</span>
          <strong>{activeCount}</strong>
          <small>{en ? "New through week 3" : "새 신청부터 수료예정까지"}</small>
        </article>
        <article className="metric-card">
          <span>{t("newFamilyStateWeek3")}</span>
          <strong>{readyCount}</strong>
          <small>{en ? "Check week 3" : "3주차 확인 필요"}</small>
        </article>
        <article className="metric-card">
          <span>{t("newFamilyStateCompleted")}</span>
          <strong>{completedCount}</strong>
          <small>{en ? "Added to the roster" : "멤버 roster 전환"}</small>
        </article>
      </section>

      <section className="new-family-insights" id="new-family-insights" aria-label={en ? "Newcomer statistics" : "새가족 통계"}>
        <NewFamilyBreakdownCard title={t("newFamilyGender")} items={genderBreakdown} total={newFamilyApplicants.length} />
        <NewFamilyBreakdownCard title={en ? "Age group" : "연령대"} items={ageBreakdown} total={newFamilyApplicants.length} />
        <NewFamilyBreakdownCard title={t("newFamilyBaptism")} items={baptismBreakdown} total={newFamilyApplicants.length} />
        <NewFamilyBreakdownCard title={t("newFamilyAssignee")} items={assigneeBreakdown} total={newFamilyApplicants.length} />
      </section>
      </PageView>

      <PageView view="new-family-sync">
      <section className="panel new-family-sync-panel" id="new-family-sync">
        <div>
          <p className="eyebrow">Google Form Intake</p>
          <h2>{en ? "Connect the application sheet" : "새가족 신청 Sheet와 연결"}</h2>
          <p className="meta">
            {en ? "The sheet syncs weekly. You can also sync it here at any time." : "주 1회 자동으로 확인하고, 필요하면 여기서 즉시 동기화할 수 있습니다."}
            {latestSync ? ` ${t("uiFamilySync")} · ${formatShortDateTime(latestSync, locale)}` : ""}
          </p>
        </div>
        <form action={syncAction}>
          <IconAction type="submit" label={t(isSyncing ? "memberSyncing" : "memberSync")} disabled={!canManageNewFamily || isSyncing}><RefreshCw size={20} aria-hidden="true" className={isSyncing ? "profile-spin" : undefined} /></IconAction>
        </form>
      </section>
      </PageView>

      <PageView view="new-family-roster">
      <div className="p1-new-family-controls">
      <section className="new-family-filter-panel" aria-label={t("newFamilyFilters")} data-filtered={statusFilter !== "all" || sortBy !== "latest"} lang={locale}>
        <label className="new-family-control">
          <span>{t("viewMemberSearch")}</span>
          <Search className="directory-search-icon" size={18} aria-hidden="true" />
          <input
            type="search"
            autoComplete="off"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setPage(0);
            }}
            title={t("newFamilySearch")}
            placeholder={locale === "en" ? "Find newcomers" : t("newFamilySearch")}
          />
        </label>
        <ActionOptions label={t("viewFilters")} icon={<Settings2 size={20} aria-hidden="true" />}>
          <div className="new-family-filter-options">
            <label className="new-family-control">
              <span>{t("newFamilyStatus")}</span>
              <select value={statusFilter} onChange={(event) => filterByStatus(event.target.value as typeof statusFilter)}>
                <option value="all">{t("newFamilyAll")} ({newFamilyApplicants.length})</option>
                {newFamilyStatusOrder.map((status) => (
                  <option key={status} value={status}>
                    {t(newFamilyStatusLabels[status])} ({statusCounts[status]})
                  </option>
                ))}
              </select>
            </label>
            <label className="new-family-control">
              <span>{t("newFamilySort")}</span>
              <select value={sortBy} onChange={(event) => {
                setSortBy(event.target.value as NewFamilySort);
                setPage(0);
              }}>
                {Object.entries(newFamilySortLabels).map(([sort, label]) => (
                  <option key={sort} value={sort}>{t(label)}</option>
                ))}
              </select>
            </label>
          </div>
        </ActionOptions>
      </section>

      {query.trim() && !pageApplicants.length && (
        <ListEmptyState inline message={t(newFamilyApplicants.length ? "newFamilyNoMatches" : "newFamilyEmpty")} />
      )}
      <div className="new-family-stage-hint" id="new-family-stage-hint" lang={locale}>
        <ArrowLeftRight size={16} aria-hidden="true" />
        {t("newFamilyStageHint")}
      </div>
      <section ref={stages} data-return-scroll="family-stages" className="panel new-family-stage-panel" aria-label={t("newFamilyStage")}
        aria-describedby="new-family-stage-hint" data-no-tab-swipe lang={locale}>
        <button
          data-stage="all"
          className={`new-family-stage-chip ${statusFilter === "all" ? "is-active" : ""}`}
          aria-pressed={statusFilter === "all"}
          type="button"
          onClick={() => filterByStatus("all")}
        >
          <span>{t("newFamilyAll")}</span>
          <strong>{newFamilyApplicants.length}</strong>
        </button>
        {newFamilyStatusOrder.map((status) => (
          <button
            data-stage={status}
            className={`new-family-stage-chip ${statusFilter === status ? "is-active" : ""} ${status}`}
            aria-pressed={statusFilter === status}
            type="button"
            key={status}
            onClick={() => filterByStatus(status)}
          >
            <span>{t(newFamilyStatusLabels[status])}</span>
            <strong>{statusCounts[status]}</strong>
          </button>
        ))}
      </section>
      </div>
      <section className="new-family-roster-layout" id="new-family-roster" aria-label={t("viewApplications")} lang={locale}>
        <div className="new-family-roster-bar">
          <span role="status">{statusFilter !== "all" && `${t(newFamilyStatusLabels[statusFilter])} · `}{t("newFamilyResults")} {visibleApplicants.length}</span>
          {pageCount > 1 ? (
            <nav className="compact-page-pagination" aria-label={t("newFamilyPages")}>
              <IconAction label={t("viewPreviousPage")} disabled={currentPage === 0} onClick={() => setPage(currentPage - 1)}>
                <ChevronLeft size={18} aria-hidden="true" />
              </IconAction>
              <span aria-live="polite">{currentPage + 1} / {pageCount}</span>
              <IconAction label={t("viewNextPage")} disabled={currentPage === pageCount - 1} onClick={() => setPage(currentPage + 1)}>
                <ChevronRight size={18} aria-hidden="true" />
              </IconAction>
            </nav>
          ) : null}
        </div>
        {latestSync && <p className="meta p1-new-family-sync">{t("uiFamilySync")} · {formatShortDateTime(latestSync, locale)}</p>}
        {pageApplicants.length === 0 && !query.trim() && (
          <div className="empty-table-state">
            <strong>{t(newFamilyApplicants.length === 0 ? "newFamilyEmpty" : "newFamilyNoMatches")}</strong>
          </div>
        )}
        {pageApplicants.length > 0 && (
          <div className="table-wrap">
            <table className="member-list-table new-family-table" aria-label={t("viewApplications")}>
              <thead>
                <tr>
                  <th scope="col">{t("newFamilyName")}</th>
                  <th scope="col" className="new-family-status-cell">{t("newFamilyStatus")}</th>
                  <th scope="col" className="new-family-desktop-cell">{t("newFamilySubmitted")}</th>
                  {showGroups ? <th scope="col" className="new-family-desktop-cell">{t("newFamilyGroup")}</th> : null}
                  {showPhones ? <th scope="col" className="new-family-desktop-cell">{t("newFamilyPhone")}</th> : null}
                  <th scope="col" className="new-family-action-cell">{t("newFamilyManage")}</th>
                </tr>
              </thead>
              <tbody>
                {pageApplicants.map((applicant) => {
                  const group = getNewFamilyExpectedGroup(applicant);
                  const shortDate = getNewFamilySubmittedDateLabel(applicant, locale, listDate);
                  return (
                    <tr
                      className={selectedApplicant?.id === applicant.id ? "selected-row" : ""}
                      key={applicant.id}
                      onClick={() => setSelectedApplicantId(applicant.id)}
                    >
                      <td>
                        <div className="member-name-cell">
                          <strong title={applicant.name}>{applicant.name}</strong>
                          {shortDate || group ? <small className="new-family-mobile-meta">{[shortDate, group].filter(Boolean).join(" · ")}</small> : null}
                          {(applicant.status === "completed" || applicant.convertedMemberId) ? <small className="new-family-registration-note">{t(newFamilyRegistrationLabel(applicant))}</small> : null}
                        </div>
                      </td>
                      <td className="new-family-status-cell">
                        <span className={`status-pill new-family-status ${applicant.status}`}>{t(newFamilyStatusLabels[applicant.status])}</span>
                      </td>
                      <td className="new-family-desktop-cell">{shortDate}</td>
                      {showGroups ? <td className="new-family-desktop-cell">{group}</td> : null}
                      {showPhones ? <td className="new-family-desktop-cell">{applicant.phone}</td> : null}
                      <td className="new-family-action-cell">
                        <IconAction
                          className="new-family-open-applicant"
                          label={`${applicant.name} · ${t("newFamilyManage")}`}
                          aria-haspopup="dialog"
                          onClick={(event) => {
                            event.stopPropagation();
                            setSelectedApplicantId(applicant.id);
                          }}
                        >
                          <ChevronRight size={18} aria-hidden="true" />
                        </IconAction>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      </PageView>
      </PageViews>
      {selectedApplicant ? (
        <ManagementDialog backdrop="confirm-modal-backdrop" panel="confirm-modal new-family-management-modal"
          labelledBy="new-family-modal-title" onDismiss={closeApplicant}>
          <div className="panel-heading">
            <div>
              <p className="eyebrow">{t("newFamilyManagement")}</p>
              <h2 id="new-family-modal-title">{selectedApplicant.name}</h2>
              <p className="meta">{t(newFamilyStatusLabels[selectedApplicant.status])} · {t(newFamilyRegistrationLabel(selectedApplicant))}</p>
              {selectedSubmittedDate ? <p className="meta">{selectedSubmittedDate}</p> : null}
            </div>
            <EditorCloseButton onClick={closeApplicant} disabled={writing} />
          </div>

          <NewFamilyApplicantDetails applicant={selectedApplicant} expectedGroup={selectedExpectedGroup} />

          <EditableForm busy={writing} action={updateAction} onSubmit={update.onSubmit} canEdit={canManageNewFamily} className="new-family-side-form" key={`update-${selectedApplicant.id}`}>
            <input name="id" type="hidden" value={selectedApplicant.id} />
            <label>
              {t("newFamilyStatus")}
              <select
                name="status"
                value={selectedStatusDraft}
                onChange={(event) => setStatusDraft({ ...selectedDraft, value: event.target.value as NewFamilyApplicant["status"] })}
              >
                {newFamilyStatusOrder.map((status) => (
                  <option key={status} value={status}>
                    {t(newFamilyStatusLabels[status])}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("newFamilyGroup")}
              <select name="expectedGroup" value={selectedDraft.group} onChange={event => setStatusDraft({ ...selectedDraft, group: event.target.value })}>
                <option value="">
                  {selectedExpectedGroup ? `${en ? "From sheet" : "시트 값 사용"} (${selectedExpectedGroup})` : (en ? "Not provided" : "미입력")}
                </option>
                {selectedApplicant.expectedGroup && !selectedManualExpectedGroupIsExisting ? (
                  <option value={selectedApplicant.expectedGroup}>{selectedApplicant.expectedGroup}</option>
                ) : null}
                {groups.map((group) => (
                  <option key={group.id} value={group.name}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
            <label>
              {t("newFamilyNote")}
              <textarea name="memo" value={selectedDraft.memo} onChange={event => setStatusDraft({ ...selectedDraft, memo: event.target.value })} placeholder={en ? "Contact and graduation notes" : "연락/수료 진행 메모"} rows={4} />
            </label>
            {shouldGuideToMemberCreation ? (
              <div className="inline-help-panel">
                <strong>{en ? "Add to the member roster to complete registration" : "수료/등록은 멤버 로스터 등록으로 완료됩니다"}</strong>
                <span>{en ? "Check the details below. Adding this person to the roster also marks them as registered." : "아래 정보를 확인하고 멤버로 등록하면 새가족 상태도 자동으로 수료/등록 처리됩니다."}</span>
              </div>
            ) : null}
            {canManageNewFamily && <button className="secondary-button" type="submit" disabled={isUpdating || Boolean(shouldGuideToMemberCreation)}>
              {isUpdating ? t("uiSaving") : shouldGuideToMemberCreation ? (en ? "Register below" : "아래에서 멤버로 등록") : (en ? "Save status" : "상태 저장")}
            </button>}
          </EditableForm>
          <NewFamilyRecoveryMessage state={update.state} subject={selectedApplicant.id} pending={isUpdating} en={en}/>

          {selectedApplicant.convertedMemberId ? (
            <RegisteredNewFamilyAssignment
              key={selectedApplicant.id}
              applicant={selectedApplicant}
              groups={groups}
              canAssign={canManageNewFamily && hasPermission(user.role, "members:write") && user.role !== "staff"}
              chosenGroup={chosenGroup} chooseGroup={chooseGroup} recovery={assign} writing={writing}
              en={en}
            />
          ) : canManageNewFamily ? (
          <form
            action={convert.action} onSubmit={convert.onSubmit}
            className={`new-family-side-form new-family-conversion-form ${shouldGuideToMemberCreation ? "is-suggested" : ""}`}
            key={`convert-${selectedApplicant.id}-${defaultConvertGroupId}`}
          >
            <input name="id" type="hidden" value={selectedApplicant.id} />
            <div className="conversion-preview">
              <strong>{en ? "Add to member roster" : "멤버 로스터 등록"}</strong>
              <span>
                {en ? "Available contact, baptism and group details will be filled in automatically." : "이름, 이메일, 연락처, 주소, 세례/등록, 예정 순 정보가 가능한 만큼 자동 기입됩니다."}
              </span>
            </div>
            <label>
              {en ? "Assign to group" : "등록할 순"}
              <select name="groupId" value={chosenGroup} disabled={writing} onChange={event => chooseGroup(event.target.value)}>
                <option value="">{en ? "Unassigned" : "미배정"}</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
            </label>
            <p className="meta">{en ? "Members become active when they are first assigned to a group." : "등록할 순을 선택하면 활동 상태로 등록됩니다. 미배정으로 등록하면 첫 순 배정 때 활동으로 전환됩니다."}</p>
            <button className="primary-button" type="submit" disabled={writing}>
              {isConverting ? t("uiSaving") : en ? "Register member" : "멤버로 등록"}
            </button>
          </form>
          ) : null}
          <NewFamilyRecoveryMessage state={convert.state} subject={selectedApplicant.id} pending={isConverting} en={en}/>

          {Object.entries(selectedApplicant.sourceData).filter(([, value]) => String(value ?? "").trim()).length > 0 ? (
            <details className="new-family-raw">
              <summary>{en ? "View original response" : "원본 응답 보기"}</summary>
              <dl>
                {Object.entries(selectedApplicant.sourceData)
                  .filter(([, value]) => String(value ?? "").trim())
                  .map(([key, value]) => (
                    <div key={key}>
                      <dt>{key}</dt>
                      <dd>{String(value)}</dd>
                    </div>
                  ))}
              </dl>
            </details>
          ) : null}
        </ManagementDialog>
      ) : null}
      {!selectedApplicant && update.state.ok && <ActionMessage state={update.state}/>}
      {!selectedApplicant && convert.state.ok && <ActionMessage state={convert.state}/>}
    </>
  );
}

function RegisteredNewFamilyAssignment({ applicant, groups, canAssign, chosenGroup, chooseGroup, recovery, writing, en }: {
  applicant: NewFamilyApplicant;
  groups: Pick<Group, "id" | "name">[];
  canAssign: boolean;
  chosenGroup: string;
  chooseGroup: (id: string) => void;
  recovery: ReturnType<typeof useRecoverableFormAction>;
  writing: boolean;
  en: boolean;
}) {
  const isAssigning = recovery.pending;
  const assignment = registeredNewFamilyAssignmentState(applicant);
  const assignedGroup = groups.find(group => group.id === applicant.registeredMember?.groupId);
  return (
    <form action={recovery.action} onSubmit={recovery.onSubmit} className="new-family-side-form new-family-conversion-form">
      <div className="conversion-preview">
        <strong>{en ? "Member linked" : "멤버 연결됨"}</strong>
        <span>{assignment === "assigned"
          ? (assignedGroup ? (en ? `Assigned: ${assignedGroup.name}` : `배정된 순: ${assignedGroup.name}`) : (en ? "Already assigned to a group" : "이미 순 배정됨"))
          : assignment === "eligible"
            ? (canAssign
              ? (en ? "Assign a group to the existing member without registering again." : "다시 등록할 필요 없이 기존 멤버에 순을 배정할 수 있습니다.")
              : (en ? "A roster manager can assign a group." : "멤버 관리 권한이 있는 담당자가 순을 배정할 수 있습니다."))
            : (en ? "Ask a roster manager to check the linked member." : "멤버 관리 담당자에게 연결 정보를 확인해주세요.")}</span>
      </div>
      {canAssign && assignment === "eligible" ? (
        <>
          <input name="id" type="hidden" value={applicant.id} />
          <label>
            {en ? "Choose group" : "배정할 순"}
            <select name="groupId" required value={chosenGroup} disabled={writing} onChange={event => chooseGroup(event.target.value)}>
              <option value="">{en ? "Select group" : "순 선택"}</option>
              {groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
            </select>
          </label>
          {applicant.registeredMember?.status === "new" ? (
            <p className="meta">{en ? "The first group assignment activates this member." : "첫 순 배정 시 활동 상태로 전환됩니다."}</p>
          ) : null}
          <button className="primary-button" type="submit" disabled={writing || groups.length === 0}>
            {isAssigning ? (en ? "Saving…" : "저장 중…") : en ? "Assign group" : "순 배정"}
          </button>
        </>
      ) : null}
      <NewFamilyRecoveryMessage state={recovery.state} subject={applicant.id} pending={isAssigning} en={en}/>
    </form>
  );
}

function NewFamilyRecoveryMessage({state, subject, pending, en}: {state: RecoveryState; subject: string; pending: boolean; en: boolean}) {
  const {t} = useLanguage();
  if (pending) return <p className="meta" role="status">{t("uiSaving")}</p>;
  if (state.subject !== subject || !state.message) return null;
  return <div className={`action-message ${state.ok ? "success" : "error"}`} role={state.ok ? "status" : "alert"}>
    {actionNotice(state.message, t)}
    {!state.ok && <p>{en ? "Your inputs stay here. Check the roster before repeating a registration or assignment if the result is uncertain." : "입력은 이 화면에 유지됩니다. 등록·배정 결과가 불확실하면 다시 시도하기 전에 명단을 확인해 주세요."}</p>}
  </div>;
}

function NewFamilyBreakdownCard({
  title,
  items,
  total,
}: {
  title: string;
  items: { label: string; count: number }[];
  total: number;
}) {
  const en = useLanguage().locale === "en";
  return (
    <article className="panel new-family-breakdown-card">
      <div className="mini-roster-heading">
        <strong>{title}</strong>
        <span>{en ? `Total: ${total}` : `전체 ${total}명 기준`}</span>
      </div>
      <div className="new-family-breakdown-list">
        {items.length > 0 ? (
          items.map((item) => {
            const percentage = total > 0 ? Math.round((item.count / total) * 100) : 0;
            return (
              <div className="new-family-breakdown-row" key={item.label}>
                <div className="new-family-breakdown-label">
                  <span>{formatNewFamilyBreakdownLabel(item.label, en)}</span>
                  <small>{percentage}%</small>
                </div>
                <div className="new-family-breakdown-bar" aria-hidden="true">
                  <span style={{ width: `${percentage}%` }} />
                </div>
                <strong>{item.count}{!en && "명"}</strong>
              </div>
            );
          })
        ) : (
          <span className="empty-mini-roster">{en ? "No data" : "표시할 데이터 없음"}</span>
        )}
      </div>
    </article>
  );
}

function StaffDeleteGate({ eventId, children }: { eventId: string; children: ReactNode }) {
  const [allowed, setAllowed] = useState(false);
  useEffect(() => {
    let active = true;
    void staffCanDeleteAttendanceSession(eventId).then(
      result => { if (active) setAllowed(result); },
      () => { if (active) setAllowed(false); },
    );
    return () => { active = false; };
  }, [eventId]);
  return allowed ? children : null;
}

export function AttendanceManager({
  user,
  prayerAttendance,
  attendanceDate: suppliedDate,
  attendanceEventId: suppliedEventId,
  attendanceEvents,
  attendanceExtraCounts = [],
  members,
  groups,
  globalStats,
}: AppDataProps & {
  prayerAttendance?: ReactNode;
  attendanceDate: string;
  attendanceTitle: string;
  attendanceEventId?: string;
  attendanceEvents: AttendanceEvent[];
}) {
  const searchParams = useSearchParams();
  const explicitAttendanceEventId = searchParams.get("eventId");
  const router = useRouter();
  const [attendanceActionError, setAttendanceActionError] = useState<Record<string, string>>({});
  const [attendanceSaved, setAttendanceSaved] = useState(false);
  const [isRefreshingRoster, startRosterRefresh] = useTransition();
  const requestedAttendanceGroupId = searchParams.get("groupId");
  const attendanceVisibleGroups = getAttendanceVisibleGroups(groups);
  const attendanceVisibleGroupIds = new Set(attendanceVisibleGroups.map((group) => group.id));
  const communityLeaderGroup = groups.find((group) => group.name.includes("공동체 리더")) ?? null;
  const { t, locale } = useLanguage();
  const fullCheck = Boolean(user.individualAccess?.includes("attendanceCheck"));
  const manageEvents = Boolean(user.individualAccess?.includes("attendanceManage"));
  const initialCurrentAttendanceMember = members.find((member) => member.authUserId === user.id) ?? members.find((member) => member.email === user.email);
  const manageableAttendanceGroups =
    fullCheck ? attendanceVisibleGroups : user.role === "staff"
      ? attendanceVisibleGroups.filter(
          (group) => group.leaderMemberId === initialCurrentAttendanceMember?.id || group.id === initialCurrentAttendanceMember?.groupId,
        )
      : user.role === "assistant"
        ? attendanceVisibleGroups.filter((group) => initialCurrentAttendanceMember?.groupId && group.id === initialCurrentAttendanceMember.groupId)
        : attendanceVisibleGroups;
  const manageableAttendanceGroupIds = new Set(manageableAttendanceGroups.map((group) => group.id));
  const shouldScopeAttendanceGroups = !fullCheck && (user.role === "staff" || user.role === "assistant");
  const initialAttendanceGroupId =
    requestedAttendanceGroupId && manageableAttendanceGroups.some((group) => group.id === requestedAttendanceGroupId)
      ? requestedAttendanceGroupId
      : requestedAttendanceGroupId === "unassigned" && !shouldScopeAttendanceGroups
        ? "unassigned"
        : shouldScopeAttendanceGroups && manageableAttendanceGroups[0]
          ? manageableAttendanceGroups[0].id
        : "all";
  const [localMembers, setLocalMembers] = useOptimistic(members);
  const attendanceLocks = useRef(new Set<string>());
  const [pendingAttendanceSnapshot, setPendingAttendanceMembers] = useState<Set<string>>(new Set());
  const [attendanceFilter, setAttendanceFilter] = useState<AttendanceFilter>("all");
  const [createEventState, createEventAction, isCreatingEvent] = useActionState(createAttendanceEvent, initialActionState);
  const [deleteEventState, deleteEventAction, isDeletingEvent] = useActionState(deleteAttendanceEvent, initialActionState);
  const [extraCountState, extraCountAction, isSavingExtraCounts] = useActionState(updateAttendanceExtraCounts, initialActionState);
  const [countsDirty, setCountsDirty] = useState(false);
  const [isPending, startTransition] = useTransition();
  const pendingAttendanceMembers = isPending ? pendingAttendanceSnapshot : new Set<string>();
  const canManageAttendance = fullCheck || hasPermission(user.role, "attendance:write");
  const canCreateEvents = manageEvents || (hasPermission(user.role, "attendance:write") && user.role !== "assistant");
  const canReadAttendanceTotals = fullCheck || manageEvents || hasPermission(user.role, "attendance:read");
  const canCheckLeaders = hasPermission(user.role, "attendance:extras:write");
  const canManageAttendanceExtraCounts = manageEvents || canCheckLeaders;
  const isWelcomeAttendanceOnly = !canManageAttendance && canManageAttendanceExtraCounts;
  const welcomeDesk = user.role === "welcome" || (canManageAttendanceExtraCounts && searchParams.get("focus") === "extras");
  const expandExtras = isWelcomeAttendanceOnly || welcomeDesk;
  const ExtraAttendanceSection = expandExtras ? "section" : "details";
  const deleteScope = attendanceDeleteScope(user.role);
  const canDeleteAttendanceEvents = deleteScope !== null;
  const [sessionMenuOpen, setSessionMenuOpen] = useState(false);
  const [attendanceSearchQuery, setAttendanceSearchQuery] = useState("");
  const [attendanceGroupId, setAttendanceGroupId] = useState(initialAttendanceGroupId);
  const [eventSearchQuery, setEventSearchQuery] = useState("");
  const [statsEventTypeFilter, setStatsEventTypeFilter] = useState("all");
  const [selectedRange, setSelectedRange] = useState<AttendanceRange>({ start: "", end: "" });
  const [statsPeriod, setStatsPeriod] = useState("all");
  const [statsGroupId, setStatsGroupId] = useState("all");
  const [eventPendingDelete, setEventPendingDelete] = useState<AttendanceEvent | null>(null);
  const [deleteAttempted, setDeleteAttempted] = useState(false);
  const [attendanceMemberModal, setAttendanceMemberModal] = useState<{
    memberId: string; mode: "menu" | "reason"; followup?: AttendanceFollowupDetails; focusEventId?: string;
    memberDate?: string;
  } | null>(null);
  const today = pacificCalendarToday();
  // Never silently redirect a stale event link or preselect a future service.
  const defaultWorship = welcomeDesk && !explicitAttendanceEventId
    ? attendanceEvents.reduce<AttendanceEvent | undefined>((latest, event) =>
        event.title === "주일 예배" && event.eventDate <= today && (!latest || event.eventDate > latest.eventDate)
          ? event : latest, undefined)
    : undefined;
  const attendanceDate = defaultWorship?.eventDate ?? suppliedDate;
  const attendanceEventId = defaultWorship?.id ?? suppliedEventId;
  const statsRange = attendanceRangeThroughToday(selectedRange, today);
  const recentThrough = attendanceDate && attendanceDate < today ? attendanceDate : completedAttendanceRange(today, 4).end;
  const readAttendanceEventIds = useAttendanceReadState(user.id, attendanceEvents, explicitAttendanceEventId);
  const hasExplicitAttendanceSelection = Boolean(defaultWorship || (explicitAttendanceEventId &&
    attendanceEvents.some(event => event.id === explicitAttendanceEventId && event.eventDate === attendanceDate)));
  const buildAttendanceHref = (eventId: string, hash = "") => {
    const params = new URLSearchParams({ eventId });
    if (welcomeDesk && hash === "#attendance-checklist") params.set("focus", "extras");
    if (!isWelcomeAttendanceOnly && attendanceGroupId !== "all") {
      params.set("groupId", attendanceGroupId);
      params.set("mode", "group");
    }
    return `/attendance?${params.toString()}${hash}`;
  };

  useEffect(() => {
    if (!isPending) {
      attendanceLocks.current.clear();
    }
  }, [isPending]);

  useEffect(() => {
    if (deleteEventState.ok) {
      window.location.href = "/attendance";
    }
  }, [deleteEventState.ok]);

  const attendanceEventTypes = useMemo(() => {
    const preferredOrder = ["주일 예배", "순모임"];
    const titles = [...new Set(attendanceEvents.map((event) => event.title))];
    return titles.sort((a, b) => {
      const preferredA = preferredOrder.indexOf(a);
      const preferredB = preferredOrder.indexOf(b);
      if (preferredA !== -1 || preferredB !== -1) {
        return (preferredA === -1 ? 99 : preferredA) - (preferredB === -1 ? 99 : preferredB);
      }
      return a.localeCompare(b);
    });
  }, [attendanceEvents]);
  const sameDateEvents = attendanceEvents
    .filter((event) => event.eventDate === attendanceDate)
    .sort((a, b) => attendanceEventTypes.indexOf(a.title) - attendanceEventTypes.indexOf(b.title));
  const eventsByDate = useMemo(() => {
    const index = new Map<string, AttendanceEvent[]>();
    for (const event of attendanceEvents) {
      const list = index.get(event.eventDate);
      if (list) list.push(event);
      else index.set(event.eventDate, [event]);
    }
    return index;
  }, [attendanceEvents]);
  const eventDateOptions = [...eventsByDate.keys()].sort((a, b) => b.localeCompare(a));
  const selectableDates = isWelcomeAttendanceOnly && welcomeDesk
    ? eventDateOptions.filter(date => eventsByDate.get(date)?.some(event => event.title === "주일 예배"))
    : eventDateOptions;
  const dateQuery = eventSearchQuery.trim().toLowerCase();
  const filteredEventDateOptions = selectableDates.filter(date => !dateQuery || date.includes(dateQuery) ||
    eventsByDate.get(date)?.some(event => attendanceEventLabel(event.title,t).toLowerCase().includes(dateQuery)));
  const formatSessionDate = (date: string) => date.slice(0, 4) === today.slice(0, 4) ? editionDayLabel(date, locale) || date : date;
  const selectedDateMatchesFilter = filteredEventDateOptions.includes(attendanceDate);
  const datePickerOptions = hasExplicitAttendanceSelection && !selectedDateMatchesFilter
    ? [attendanceDate, ...filteredEventDateOptions] : filteredEventDateOptions;
  const attendanceDateIndex = hasExplicitAttendanceSelection ? selectableDates.indexOf(attendanceDate) : -1;
  const previousAttendanceDate = attendanceDateIndex >= 0 ? selectableDates[attendanceDateIndex + 1] : undefined;
  const nextAttendanceDate = attendanceDateIndex > 0 ? selectableDates[attendanceDateIndex - 1] : undefined;
  function selectAttendanceDate(date: string | undefined) {
    if (!date || isSavingExtraCounts || (hasExplicitAttendanceSelection && date === attendanceDate)) return;
    if (countsDirty && !window.confirm(t("atDiscardCounts"))) return;
    const events = eventsByDate.get(date);
    const event = events?.find(item => item.title === "주일 예배") ?? events?.[0];
    // Reload the date so saved and unsaved form state cannot carry into a different event.
    if (event) window.location.assign(buildAttendanceHref(event.id, "#attendance-checklist"));
  }
  const selectedAttendanceEvent = attendanceEvents.find((event) => event.id === attendanceEventId) ?? null;
  const deleteButton = canDeleteAttendanceEvents && selectedAttendanceEvent &&
    selectedAttendanceEvent.id === explicitAttendanceEventId ? (
      <button className="danger-text-button attendance-event-delete-inline" type="button"
        disabled={!canManageAttendance || isDeletingEvent} onClick={() => {
          setDeleteAttempted(false);
          setEventPendingDelete(selectedAttendanceEvent);
        }}>
        {t("atDeleteEvent")}
      </button>
    ) : null;
  const unreadAttendanceEventIds = new Set(attendanceEvents.filter((event) => !readAttendanceEventIds.has(event.id)).map((event) => event.id));
  const currentAttendanceMember = localMembers.find((member) => member.authUserId === user.id) ?? localMembers.find((member) => member.email === user.email);
  const attendanceStats = user.role === "member" && !fullCheck && !manageEvents ? undefined : globalStats?.attendance;

  const activeMembers = localMembers
    .filter(isAttendanceRosterMember)
    .filter((member) => !member.groupId || attendanceVisibleGroupIds.has(member.groupId))
    .filter((member) => !shouldScopeAttendanceGroups || Boolean(member.groupId && manageableAttendanceGroupIds.has(member.groupId)))
    .filter((member) => fullCheck || user.role !== "member" || member.id === currentAttendanceMember?.id);
  const groupAttendanceStats = attendanceStats?.groupAttendanceStats ?? attendanceVisibleGroups.map((group) => {
    const groupMembers = activeMembers.filter((member) => member.groupId === group.id);
    const presentCount = groupMembers.filter((member) => member.present).length;
    return {
      id: group.id,
      name: group.name,
      presentCount,
      totalCount: groupMembers.length,
      rate: groupMembers.length ? Math.round((presentCount / groupMembers.length) * 100) : 0,
    };
  });
  const unassignedMembers = activeMembers.filter((member) => !member.groupId);
  const aggregateStatsEvents = attendanceEvents.filter(
    (event) =>
      (statsEventTypeFilter === "all" || event.title === statsEventTypeFilter) &&
      inAttendanceRange(event.eventDate, statsRange),
  );
  const aggregateEventIds = new Map(aggregateStatsEvents.map(event => [event.id, event.eventDate]));
  const aggregateGroupStats = attendanceStats ? [] : [
    ...attendanceVisibleGroups.map((group) => {
      const groupMembers = activeMembers.filter((member) => member.groupId === group.id);
      return buildAggregateAttendanceStat(
        statsEventTypeFilter,
        group.id,
        group.name,
        groupMembers,
        aggregateEventIds,
      );
    }),
    buildAggregateAttendanceStat(
      statsEventTypeFilter,
      "unassigned",
      "미배정",
      activeMembers.filter((member) => !member.groupId),
      aggregateEventIds,
    ),
  ].filter((group) => group.memberCount > 0 && (statsGroupId === "all" || group.id === statsGroupId));
  const selectedExtraCounts = attendanceExtraCounts.find((row) => row.eventDate === attendanceDate);
  const attendanceExtraValues = {
    visitorCount: selectedExtraCounts?.visitorCount ?? 0,
    newFamilyCount: selectedExtraCounts?.newFamilyCount ?? 0,
    note: selectedExtraCounts?.note ?? "",
  };
  const worshipEventForDate = sameDateEvents.find((event) => event.title === "주일 예배") ?? null;
  const communityLeaderMembers = localMembers
    .filter(isAttendanceRosterMember)
    .map((member) => ({ member, leaderRole: getCommunityLeaderRole(member) }))
    .filter(({ member, leaderRole }) => leaderRole || (communityLeaderGroup && member.groupId === communityLeaderGroup.id))
    .sort((a, b) => {
      const roleOrder: Record<CommunityLeaderRole | "", number> = { clergy: 0, team_leader: 1, elder: 2, deaconess: 3, "": 4 };
      return roleOrder[a.leaderRole] - roleOrder[b.leaderRole] || a.member.name.localeCompare(b.member.name);
    });
  const clergyAttendanceCount = communityLeaderMembers.filter(
    ({ member, leaderRole }) => leaderRole === "clergy" && getMemberAttendanceStatus(member, worshipEventForDate?.id) === "present",
  ).length;
  const teamLeaderPlusAttendanceCount = communityLeaderMembers.filter(
    ({ member, leaderRole }) => isTeamLeaderPlusRole(leaderRole) && getMemberAttendanceStatus(member, worshipEventForDate?.id) === "present",
  ).length;
  const worshipEventIdsForDate = sameDateEvents.filter((event) => event.title === "주일 예배").map((event) => event.id);
  const groupMeetingEventIdsForDate = sameDateEvents.filter((event) => event.title === "순모임").map((event) => event.id);
  const combinedAttendanceEventIdsForDate = [...worshipEventIdsForDate, ...groupMeetingEventIdsForDate];
  const combinedGroupTotalRows =
    combinedAttendanceEventIdsForDate.length > 0
      ? [
          ...attendanceVisibleGroups.map((group) => {
            const groupMembers = activeMembers.filter((member) => member.groupId === group.id);
            const presentCount = groupMembers.filter((member) => isPresentForAnyEvent(member, combinedAttendanceEventIdsForDate)).length;
            const worshipPresentCount = groupMembers.filter((member) => isPresentForAnyEvent(member, worshipEventIdsForDate)).length;
            const groupMeetingPresentCount = groupMembers.filter((member) => isPresentForAnyEvent(member, groupMeetingEventIdsForDate)).length;
            return {
              id: group.id,
              name: group.name,
              presentCount,
              worshipPresentCount,
              groupMeetingPresentCount,
              totalCount: groupMembers.length,
              rate: groupMembers.length ? Math.round((presentCount / groupMembers.length) * 100) : 0,
            };
          }),
          (() => {
            const presentCount = unassignedMembers.filter((member) => isPresentForAnyEvent(member, combinedAttendanceEventIdsForDate)).length;
            const worshipPresentCount = unassignedMembers.filter((member) => isPresentForAnyEvent(member, worshipEventIdsForDate)).length;
            const groupMeetingPresentCount = unassignedMembers.filter((member) => isPresentForAnyEvent(member, groupMeetingEventIdsForDate)).length;
            return {
              id: "unassigned",
              name: "미배정",
              presentCount,
              worshipPresentCount,
              groupMeetingPresentCount,
              totalCount: unassignedMembers.length,
              rate: unassignedMembers.length ? Math.round((presentCount / unassignedMembers.length) * 100) : 0,
            };
          })(),
        ]
      : [];
  const actualGroupStats = groupAttendanceStats.map(group => ({ ...group,
    presentCount: "actualPresentCount" in group && typeof group.actualPresentCount === "number" ? group.actualPresentCount : group.presentCount,
    totalCount: "registeredCount" in group && typeof group.registeredCount === "number" ? group.registeredCount : group.totalCount,
  }));
  const attendanceGroupTotalRows = (combinedGroupTotalRows.length > 0 ? combinedGroupTotalRows : actualGroupStats)
    .filter((group) => group.totalCount > 0)
    .map((group) => ({
      ...group,
      worshipPresentCount: "worshipPresentCount" in group && typeof group.worshipPresentCount === "number" ? group.worshipPresentCount : group.presentCount,
      groupMeetingPresentCount:
        "groupMeetingPresentCount" in group && typeof group.groupMeetingPresentCount === "number" ? group.groupMeetingPresentCount : 0,
    }));
  const youthAttendanceTotal = attendanceGroupTotalRows.reduce((total, group) => total + group.presentCount, 0);
  const youthWorshipAttendanceTotal = attendanceGroupTotalRows.reduce((total, group) => total + group.worshipPresentCount, 0);
  const youthGroupMeetingAttendanceTotal = attendanceGroupTotalRows.reduce((total, group) => total + group.groupMeetingPresentCount, 0);
  const externalAttendanceTotal =
    clergyAttendanceCount +
    teamLeaderPlusAttendanceCount +
    attendanceExtraValues.visitorCount +
    attendanceExtraValues.newFamilyCount;
  const totalAttendanceWithExtras = youthAttendanceTotal + externalAttendanceTotal;
  const totalWorshipAttendanceWithExtras = youthWorshipAttendanceTotal + externalAttendanceTotal;
  const aggregateStatsFromTrend = Object.values(
    (attendanceStats?.eventGroupTrend ?? []).reduce<
      Record<string, { eventType: string; id: string; name: string; memberCount: number; possibleCount: number; presentCount: number; excusedCount: number }>
    >((rows, row) => {
      if (statsEventTypeFilter !== "all" && row.eventType !== statsEventTypeFilter) return rows;
      if (!inAttendanceRange(row.eventDate, statsRange)) return rows;
      const current = rows[row.groupId] ?? {
        eventType: statsEventTypeFilter,
        id: row.groupId,
        name: row.groupName,
        memberCount: row.totalCount,
        possibleCount: 0,
        presentCount: 0,
        excusedCount: 0,
      };
      rows[row.groupId] = {
        ...current,
        memberCount: Math.max(current.memberCount, row.totalCount),
        possibleCount: current.possibleCount + row.totalCount,
        presentCount: current.presentCount + row.presentCount,
        excusedCount: current.excusedCount + row.excusedCount,
      };
      return rows;
    }, {}),
  ).map((group) => ({
    ...group,
    rate: group.possibleCount ? Math.round((group.presentCount / group.possibleCount) * 100) : 0,
  }));
  const displayAggregateGroupStats = (attendanceStats?.eventGroupTrend ? aggregateStatsFromTrend : aggregateGroupStats).filter(
    (group) => group.memberCount > 0 && (statsGroupId === "all" || group.id === statsGroupId),
  );
  const displayAggregateTotals = displayAggregateGroupStats.reduce(
    (totals, group) => ({
      memberCount: totals.memberCount + group.memberCount,
      possibleCount: totals.possibleCount + group.possibleCount,
      presentCount: totals.presentCount + group.presentCount,
      excusedCount: totals.excusedCount + group.excusedCount,
    }),
    { memberCount: 0, possibleCount: 0, presentCount: 0, excusedCount: 0 },
  );
  const displayAggregateRate = displayAggregateTotals.possibleCount
    ? Math.round((displayAggregateTotals.presentCount / displayAggregateTotals.possibleCount) * 100)
    : 0;
  const displayAggregateAbsentCount = Math.max(
    displayAggregateTotals.possibleCount - displayAggregateTotals.presentCount - displayAggregateTotals.excusedCount,
    0,
  );
  const dailyTrendPoints = filterDailyAttendance(
    attendanceStats?.dailyGroupTrend ?? buildDailyGroupAttendance(activeMembers, attendanceEvents),
    statsRange,
    statsGroupId,
  );
  const dailyTotalPoints = statsGroupId === "all"
    ? attendanceStats?.dailyTotals.filter((point) => inAttendanceRange(point.date, statsRange))
    : undefined;
  const comparisonRows = [...displayAggregateGroupStats].sort((a, b) => b.rate - a.rate).slice(0, 8);
  const attendanceMembers = activeMembers.filter((member) => {
    const status = getMemberAttendanceStatus(member, attendanceEventId);
    const normalizedQuery = attendanceSearchQuery.trim().toLowerCase();
    const matchesQuery = normalizedQuery
      ? [member.displayName, member.groupName].some((value) => value.toLowerCase().includes(normalizedQuery))
      : true;
    const matchesGroup =
      attendanceGroupId === "all" ||
      (attendanceGroupId === "unassigned" ? !member.groupId : member.groupId === attendanceGroupId);
    if (attendanceFilter === "unrecorded") return matchesQuery && matchesGroup && Boolean(attendanceEventId) && expectsAttendance(member, attendanceDate) && !member.attendanceHistory.some(record => record.eventId === attendanceEventId);
    if (attendanceFilter === "present") return matchesQuery && matchesGroup && status === "present";
    if (attendanceFilter === "absent") return matchesQuery && matchesGroup && status === "absent" && member.attendanceHistory.some(record => record.eventId === attendanceEventId) && expectsAttendance(member, attendanceDate);
    if (attendanceFilter === "excused") return matchesQuery && matchesGroup && status === "excused";
    return matchesQuery && matchesGroup;
  });
  const attendanceOverviewMembers = activeMembers.filter((member) => {
    const normalizedQuery = attendanceSearchQuery.trim().toLowerCase();
    const matchesQuery = normalizedQuery
      ? [member.displayName, member.groupName].some((value) => value.toLowerCase().includes(normalizedQuery))
      : true;
    const matchesGroup =
      attendanceGroupId === "all" ||
      (attendanceGroupId === "unassigned" ? !member.groupId : member.groupId === attendanceGroupId);
    return matchesQuery && matchesGroup;
  });
  const overviewGroupName =
    attendanceGroupId === "all"
      ? t("atAllGroups")
      : attendanceGroupId === "unassigned"
        ? t("atUnassigned")
        : attendanceVisibleGroups.find((group) => group.id === attendanceGroupId)?.name ?? t("atUnassigned");
  const attendanceGroupOptions = [
    ...(shouldScopeAttendanceGroups ? [] : [{ id: "all", name: t("atAll") }]),
    ...(isWelcomeAttendanceOnly
      ? []
      : !fullCheck && user.role === "member"
        ? attendanceVisibleGroups
            .filter((group) => currentAttendanceMember?.groupId && group.id === currentAttendanceMember.groupId)
            .map((group) => ({ id: group.id, name: group.name }))
        : manageableAttendanceGroups.map((group) => ({ id: group.id, name: group.name }))),
    ...(isWelcomeAttendanceOnly || shouldScopeAttendanceGroups || (!fullCheck && user.role === "member" && currentAttendanceMember?.groupId)
      ? []
      : [{ id: "unassigned", name: t("atUnassigned") }]),
  ];
  const attendanceOverviewEvents = getAttendanceOverviewEvents(sameDateEvents, selectedAttendanceEvent?.id);
  const hasCombinedAttendance = attendanceOverviewEvents.length === 2 &&
    attendanceOverviewEvents.some((event) => event.title === "주일 예배") &&
    attendanceOverviewEvents.some((event) => event.title === "순모임");
  const handleToggleBothAttendance = (member: Member, nextPresent: boolean) => {
    saveAttendance(member, attendanceOverviewEvents, nextPresent,
      () => toggleBothAttendance(member.id, attendanceOverviewEvents.map((event) => event.id), nextPresent));
  };
  const attendanceOverviewStats = attendanceOverviewEvents.map((event) => {
    const presentCount = attendanceOverviewMembers.filter((member) => getMemberAttendanceStatus(member, event.id) === "present").length;
    const expected = attendanceOverviewMembers.filter(member => expectsAttendance(member, event.eventDate));
    const expectedPresent = expected.filter(member => getMemberAttendanceStatus(member, event.id) === "present").length;
    return { event, presentCount, expectedCount: expected.length, expectedPresent };
  });
  const attendanceCheckEvents = attendanceOverviewEvents.length > 0 ? attendanceOverviewEvents : sameDateEvents;
  const attendanceOverviewRows = attendanceOverviewMembers.map((member) => {
    const statuses = attendanceOverviewEvents.map((event) => ({
      event,
      status: getMemberAttendanceStatus(member, event.id),
    }));
    const missedCount = statuses.filter((item) => item.status === "absent" && expectsAttendance(member, item.event.eventDate)).length;
    const presentCount = statuses.filter((item) => item.status === "present").length;
    return { member, missedCount, presentCount, statuses, bothPresent: hasCombinedAttendance && presentCount === statuses.length };
  });
  const unrecorded = (member: Member, event: AttendanceEvent) => !member.attendanceHistory.some(record => record.eventId === event.id);
  const unrecordedCount = attendanceOverviewRows.filter(({ member, statuses }) =>
    statuses.some(({ event }) => unrecorded(member, event) && expectsAttendance(member, event.eventDate))).length;
  const filteredOverviewRows = attendanceOverviewRows.filter(({ member, statuses }) =>
    attendanceFilter === "all" || statuses.some(({ status, event }) => attendanceFilter === "unrecorded"
      ? unrecorded(member, event) && expectsAttendance(member, event.eventDate)
      : status === attendanceFilter && (status !== "absent" || (!unrecorded(member,event) && expectsAttendance(member, event.eventDate)))));
  const noRosterMatches = Boolean(attendanceSearchQuery.trim()) &&
    (attendanceOverviewEvents.length ? !filteredOverviewRows.length : !attendanceMembers.length);
  const memberDate = attendanceMemberModal?.memberDate;
  const modalEvents = memberDate ? attendanceEvents.filter(event => event.eventDate === memberDate &&
    (event.title === "주일 예배" || event.title === "순모임")) : attendanceCheckEvents;
  const selectedAttendanceModalMember = attendanceMemberModal && (!memberDate ||
    (canManageAttendance && modalEvents.length && (!fullCheck || memberDate === attendanceDate)))
    ? activeMembers.find((member) => member.id === attendanceMemberModal.memberId) ?? null
    : null;
  const handleToggleAttendanceEvent = (member: Member, event: AttendanceEvent, nextPresent: boolean) => {
    saveAttendance(member, [event], nextPresent, () => toggleAttendance(member.id, event.id, nextPresent));
  };
  function saveAttendance(member: Member, events: AttendanceEvent[], nextPresent: boolean, save: () => Promise<void>, preserveReason = true) {
    // Keep the lock until React commits the refreshed server props, not merely the HTTP response.
    if (attendanceLocks.current.has(member.id) || isRefreshingRoster) return;
    if (navigator.onLine === false) {
      setAttendanceActionError(errors => ({...errors, [member.id]: `${member.displayName}: ${locale === "en" ? "Offline. Reconnect and mark attendance again." : "연결이 끊겼습니다. 연결 후 다시 체크해 주세요."}`}));
      return;
    }
    attendanceLocks.current.add(member.id);
    setPendingAttendanceMembers(new Set(attendanceLocks.current));
    setAttendanceActionError(errors => { const next = {...errors}; delete next[member.id]; return next; });
    startTransition(async () => {
      setLocalMembers((current) => current.map((item) => item.id !== member.id ? item : {
        ...item,
        present: events.some((event) => event.id === attendanceEventId) ? nextPresent : item.present,
        attendanceHistory: events.reduce((history, event) => updateLocalAttendanceHistory({
          attendanceDate: event.eventDate, attendanceTitle: event.title, eventId: event.id, history, nextPresent, preserveReason,
        }), item.attendanceHistory),
      }));
      try {
        await save();
        setAttendanceSaved(true);
      } catch {
        startTransition(() => {
          setLocalMembers((current) => restoreAttendanceEvents(current, member, events.map((event) => event.id), attendanceEventId));
          // Reconcile even when a write succeeded but a later audit/revalidation failed.
          router.refresh();
        });
        setAttendanceActionError(errors => ({...errors, [member.id]: `${member.displayName}: ${t("atCheckFailed")}`}));
      }
    });
  }
  const handleToggleLeaderExtraAttendance = (member: Member, nextPresent: boolean) => {
    if (!worshipEventForDate) return;
    saveAttendance(member, [worshipEventForDate], nextPresent,
      () => toggleLeaderExtraAttendance(member.id, worshipEventForDate.id, nextPresent), false);
  };
  const rosterRefresh = <button className="secondary-button attendance-roster-refresh" type="button"
    disabled={isRefreshingRoster || isPending}
    aria-label={t(isRefreshingRoster ? "atRefreshingRoster" : "atRefreshRoster")}
    aria-busy={isRefreshingRoster}
    onClick={() => startRosterRefresh(() => router.refresh())}>
    <RefreshCw aria-hidden size={16} className="attendance-refresh-icon" />
    <span className="attendance-refresh-label">{t(isRefreshingRoster ? "atRefreshingRoster" : "atRefreshRoster")}</span>
  </button>;
  const extraCountsSection = canManageAttendanceExtraCounts && (
    <ExtraAttendanceSection id="attendance-extra-entry" className={attendanceCss.extraSection} lang={locale}
      data-welcome={welcomeDesk || undefined}>
      {!welcomeDesk && (expandExtras ? <h2>{t("atExtra")}</h2> : <summary>{t("atExtra")}<ChevronRight size={17} aria-hidden /></summary>)}
      <div className={attendanceCss.extraInner}>
        {hasExplicitAttendanceSelection && (!welcomeDesk || worshipEventForDate) ? <>
          <AttendanceExtraCounts key={attendanceDate + ":" + (selectedExtraCounts?.updatedAt ?? "")}
            date={attendanceDate} values={attendanceExtraValues} action={extraCountAction} pending={isSavingExtraCounts}
            welcomeDesk={welcomeDesk} onDirtyChange={setCountsDirty}
            hasSavedCount={Boolean(selectedExtraCounts) || extraCountState.ok}
            feedback={extraCountState.ok ? null : <ActionMessage state={extraCountState} />} />
          {canCheckLeaders && <details className={attendanceCss.leaderDetails} open={welcomeDesk || undefined}>
            <summary>
              <ChevronRight size={17} aria-hidden />
              <span>{t("atLeaders")}</span>
              <small>{t("atClergy")} {clergyAttendanceCount} · {t("atTeamLeaders")} {teamLeaderPlusAttendanceCount}</small>
            </summary>
            {welcomeDesk && <div className={attendanceCss.leaderTools}>
              <small>{t("atInstantCheck")}</small>{rosterRefresh}
            </div>}
            {worshipEventForDate ? (
              communityLeaderMembers.length > 0 ? (
                <div className={attendanceCss.leaderList}>
                  {communityLeaderMembers.map(({ member, leaderRole }) => {
                    const isPresent = getMemberAttendanceStatus(member, worshipEventForDate.id) === "present";
                    return (
                      <button className={attendanceCss.leaderRow} key={member.id} type="button"
                        disabled={pendingAttendanceMembers.has(member.id) || !leaderRole || isRefreshingRoster}
                        aria-busy={pendingAttendanceMembers.has(member.id)}
                        aria-pressed={isPresent}
                        onClick={() => handleToggleLeaderExtraAttendance(member, !isPresent)}>
                        <span><MemberName inline id={member.id} name={member.displayName} /><small>{t(leaderRole ? attendanceLeaderLabels[leaderRole] : "atNeedRole")}</small></span>
                        <strong>{leaderRole && isPresent && <Check size={16} aria-hidden />}
                          {leaderRole ? t(isPresent ? "atPresent" : "atAbsent") : t("atNeedRole")}</strong>
                      </button>
                    );
                  })}
                </div>
              ) : <p className={attendanceCss.muted}>{t("atNoLeaders")}</p>
            ) : <p className={attendanceCss.muted}>{t("atNoWorship")}</p>}
          </details>}
        </> : <p className={attendanceCss.muted}>{t(welcomeDesk && (hasExplicitAttendanceSelection || !selectableDates.length) ? "atNoWorship" : "atMissingEvent")}</p>}
      </div>
    </ExtraAttendanceSection>
  );

  return (
    <>
      <header data-help-row className={attendanceCss.pageHeading} lang={locale}>
        <div className={attendanceCss.pageHeadingTitle}>
          <h1>{t("attendance")}<TitleHelp /></h1>
          <span>{user.role === "welcome" ? t("atWelcomeDesk") : <MemberName name={user.name} />}</span>
        </div>
        {canCreateEvents && <a className="secondary-button" href="#attendance-create">
          <Plus size={16} aria-hidden />{t("viewAddEvent")}
        </a>}
      </header>
      {Object.keys(attendanceActionError).length > 0 && <div className="attendance-action-error" role="alert">
        {Object.entries(attendanceActionError).map(([id, message]) => <p key={id}>{message}</p>)}
      </div>}
      <div role="status" className="meta">{pendingAttendanceMembers.size > 0 ? t("uiSaving")
        : attendanceSaved && !Object.keys(attendanceActionError).length ? t("uiSaved") : ""}</div>
      <PageViews defaultView="attendance-checklist" views={[
        { id: "attendance-checklist", label: "viewAttendance" },
        ...(canManageAttendance ? [{ id: "attendance-members", label: "atByMember" as const }] : []),
        ...(prayerAttendance ? [{ id: "attendance-prayer", label: "mxPrayerTab" as const }] : []),
        { id: "attendance-stats", label: "viewStatistics" },
        ...(canCreateEvents ? [{ id: "attendance-create", label: "viewAddEvent" as const, navigation: false }] : []),
      ]}>
      <div className="attendance-page-flow">
      {eventPendingDelete ? (
        <div
          className="confirm-modal-backdrop"
          role="presentation"
          onClick={() => { if (!isDeletingEvent) setEventPendingDelete(null); }}
        >
          <div
            aria-labelledby="attendance-event-delete-title"
            aria-modal="true"
            className="confirm-modal"
            role="dialog"
            onClick={(event) => event.stopPropagation()}
          >
            <div className="confirm-modal-copy">
              <span className="status-pill inactive">{t("atDeleteEvent")}</span>
              <h2 id="attendance-event-delete-title">{t("atDeleteDay")}</h2>
              <p>
                <strong>{eventPendingDelete.eventDate}</strong> · {t("atDeleteDayScope")}
              </p>
              {deleteAttempted && !isDeletingEvent && !deleteEventState.ok && deleteEventState.message &&
                <p role="alert" className="action-message error">{t(
                  deleteEventState.message === "attendance_linked_gathering" ? "atLinkedGathering" :
                  deleteEventState.message === "attendance_denied" ? "atDeleteDenied" : "atDeleteFailed"
                )}</p>}
            </div>
            <div className="confirm-modal-actions">
              <button className="secondary-button" type="button" disabled={isDeletingEvent} onClick={() => setEventPendingDelete(null)}>
                {t("atCancelDelete")}
              </button>
              <form action={deleteEventAction} onSubmit={() => setDeleteAttempted(true)}>
                <input name="id" type="hidden" value={eventPendingDelete.id} />
                <button
                  className="danger-button"
                  type="submit"
                  disabled={!canManageAttendance || !canDeleteAttendanceEvents || isDeletingEvent}
                >
                  {t("atDeleteConfirm")}
                </button>
              </form>
            </div>
          </div>
        </div>
      ) : null}
      {selectedAttendanceModalMember && attendanceMemberModal?.mode === "menu" ? (
        <AttendanceMemberDialog
          events={attendanceEvents}
          selected={attendanceMemberModal.followup ? [] : modalEvents}
          end={memberDate ?? recentThrough}
          followup={attendanceMemberModal.followup}
          focusEventId={attendanceMemberModal.focusEventId}
          member={selectedAttendanceModalMember}
          canViewDetail={!fullCheck && !selectedAttendanceModalMember.attendanceHistoryHidden}
          onClose={() => setAttendanceMemberModal(null)}
          onReason={canManageAttendance && !attendanceMemberModal.followup && !pendingAttendanceMembers.has(selectedAttendanceModalMember.id)
            ? () => setAttendanceMemberModal({ ...attendanceMemberModal, mode: "reason" }) : undefined}
          onMarkPresent={canManageAttendance && !attendanceMemberModal.followup && !isRefreshingRoster &&
            !pendingAttendanceMembers.has(selectedAttendanceModalMember.id)
            ? (event) => {
              setAttendanceMemberModal(null);
              handleToggleAttendanceEvent(selectedAttendanceModalMember, event, true);
            } : undefined}
        />
      ) : null}
      {selectedAttendanceModalMember && attendanceMemberModal?.mode === "reason" ? (
        <AttendanceReasonModal
          attendanceDate={memberDate ?? attendanceDate}
          attendanceEvents={modalEvents}
          focusEventId={attendanceMemberModal.focusEventId}
          canManageAttendance={canManageAttendance}
          member={selectedAttendanceModalMember}
          onBack={() => setAttendanceMemberModal({ ...attendanceMemberModal, mode: "menu" })}
          onClose={() => setAttendanceMemberModal(null)}
        />
      ) : null}

      {canManageAttendance && <PageView view="attendance-members" activeOnly>
        <AttendanceByMember members={activeMembers} groups={attendanceGroupOptions} initialGroup={initialAttendanceGroupId}
          events={attendanceEvents} today={today} pending={pendingAttendanceMembers} refreshing={isRefreshingRoster}
          onToggle={handleToggleAttendanceEvent}
          onDetails={(member, event) => {
            // Delegated readers receive notes for the selected date only.
            if (fullCheck && attendanceDate !== event.eventDate) {
              router.replace(buildAttendanceHref(event.id, "#attendance-members"), { scroll: false });
            }
            setAttendanceMemberModal({ memberId: member.id, mode: "menu", focusEventId: event.id, memberDate: event.eventDate });
          }} />
      </PageView>}
      {prayerAttendance && <PageView view="attendance-prayer" activeOnly>{prayerAttendance}</PageView>}
      <PageView view="attendance-stats">
      <div id="attendance-stats" />
      {!isWelcomeAttendanceOnly && (canManageAttendance || user.role === "leader") && (
        <AttendanceFollowup members={activeMembers} events={attendanceEvents} groups={manageableAttendanceGroups} today={today}
          allowUnassigned={!shouldScopeAttendanceGroups} showReasonNotes={!fullCheck}
          onOpenMember={(memberId, followup) => setAttendanceMemberModal({ memberId, mode: "menu", followup })} />
      )}

      {canReadAttendanceTotals ? (
        <section className="attendance-total-panel pinned-attendance-total" aria-label={t("uiWorshipTotals")}>
          <div className="attendance-total-heading">
            <div>
              <span className="eyebrow">{t("uiWorshipTotals")}</span>
              <h2>{attendanceDate}</h2>
            </div>
          </div>
          <div className="attendance-total-hero-grid">
            <article className="attendance-total-hero-card primary">
              <span>{t("uiWorshipTotal")}</span>
              <strong>{totalAttendanceWithExtras}</strong>
              <small>{t("uiAttendanceFormula")}</small>
              <div className="attendance-total-substats" aria-label={t("uiWorshipDetails")}>
                <span>{t("uiWorship")} {totalWorshipAttendanceWithExtras}</span>
                <span>{t("uiMeeting")} {youthGroupMeetingAttendanceTotal}</span>
              </div>
            </article>
            <article className="attendance-total-hero-card">
              <span>{t("uiYouth")}</span>
              <strong>{youthAttendanceTotal}</strong>
              <small>{t("uiYouthHelp")}</small>
              <div className="attendance-total-substats" aria-label={t("uiYouthDetails")}>
                <span>{t("uiWorship")} {youthWorshipAttendanceTotal}</span>
                <span>{t("uiMeeting")} {youthGroupMeetingAttendanceTotal}</span>
              </div>
            </article>
          </div>
        </section>
      ) : null}

      <section className="panel attendance-trend-card" aria-label={t("uiTrend")}>
        <div className="panel-heading compact-heading">
          <div>
            <h2>{t("uiTrend")}</h2>
            <p className="meta">{statsGroupId === "all" ? t("uiTrendAll") : t("uiTrendGroup")}</p>
            <p className="meta">{selectedRange.start || selectedRange.end ? `${selectedRange.start || t("uiFirst")} ~ ${selectedRange.end || t("uiLatest")}` : t("uiAllTime")}</p>
          </div>
          <span>{dailyTotalPoints?.length ?? dailyTrendPoints.length}{t("uiDays")}</span>
        </div>
        <AttendanceLineChart points={dailyTrendPoints} totals={dailyTotalPoints} youthLabel={statsGroupId === "all" ? t("uiYouth") : t("uiGroupAttendance")} />
      </section>

      {canReadAttendanceTotals && <section className="attendance-stats-breakdown" lang={locale}>
        <h2>{t("atExtra")}</h2>
        <div className="attendance-total-breakdown" aria-label={t("atExtra")}>
          <article>
            <span>{t("uiClergy")}</span>
            <strong>{clergyAttendanceCount}</strong>
          </article>
          <article>
            <span>{t("uiLeaders")}</span>
            <strong>{teamLeaderPlusAttendanceCount}</strong>
          </article>
          <article>
            <span>{t("uiGuests")}</span>
            <strong>{attendanceExtraValues.visitorCount}</strong>
          </article>
          <article>
            <span>{t("uiNewcomers")}</span>
            <strong>{attendanceExtraValues.newFamilyCount}</strong>
          </article>
        </div>
        <details className="attendance-group-totals" lang={locale}>
          <summary>{t("atGroupTotals")}</summary>
          <div className="attendance-total-grid" aria-label={t("atGroupTotals")}>
          {attendanceGroupTotalRows.map((group) => (
            <div className="attendance-total-chip" key={group.id}>
              <span>{group.id === "unassigned" ? t("uiUnassigned") : group.name}</span>
              <strong>{group.presentCount}</strong>
              <small>
                {t("uiWorship")} {group.worshipPresentCount} {t("uiAndGroup")} {group.groupMeetingPresentCount}
              </small>
            </div>
          ))}
          </div>
        </details>
      </section>}

      <DisclosurePanel
        id="attendance-stats-details"
        title={t("uiDetailedStats")}
        meta={selectedRange.start || selectedRange.end ? `${selectedRange.start || t("uiFirst")} ~ ${selectedRange.end || t("uiLatest")}` : t("uiAllTime")}
      >
        <section className="attendance-insight-panel" aria-label={t("uiInteractiveStats")}>
          <div className="attendance-stats-toolbar">
            <label>
              {t("uiEventType")}
              <select value={statsEventTypeFilter} onChange={(event) => setStatsEventTypeFilter(event.target.value)}>
                <option value="all">{t("uiAllEvents")}</option>
                {attendanceEventTypes.map((title) => (
                  <option key={title} value={title}>
                    {attendanceEventLabel(title, t)}
                  </option>
                ))}
              </select>
            </label>
            <label>{t("uiPeriod")}
              <select value={statsPeriod} onChange={(event) => {
                const period = event.target.value;
                setStatsPeriod(period);
                if (period !== "custom") setSelectedRange(attendancePresetRange(Number(period) || 0, eventDateOptions.find(date => date <= today) ?? ""));
              }}>
                <option value="all">{t("uiAllTime")}</option><option value="4">{t("uiFourWeeks")}</option><option value="12">{t("uiTwelveWeeks")}</option><option value="custom">{t("uiCustom")}</option>
              </select>
            </label>
            <label>{t("uiStart")}<input type="date" aria-label={t("uiStatsStart")} value={selectedRange.start} max={statsRange.end} onChange={(event) => {
              const start = event.target.value; setStatsPeriod("custom");
              setSelectedRange((range) => ({ start, end: range.end && start > range.end ? start : range.end }));
            }} /></label>
            <label>{t("uiEnd")}<input type="date" aria-label={t("uiStatsEnd")} value={selectedRange.end} min={selectedRange.start || undefined} max={today} onChange={(event) => {
              const end = event.target.value; setStatsPeriod("custom");
              setSelectedRange((range) => ({ end, start: range.start && end && end < range.start ? end : range.start }));
            }} /></label>
            <label>
              {t("uiGroup")}
              <select value={statsGroupId} onChange={(event) => setStatsGroupId(event.target.value)}>
                <option value="all">{t("uiAllGroups")}</option>
                {attendanceVisibleGroups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
                <option value="unassigned">{t("uiUnassigned")}</option>
              </select>
            </label>
          </div>

          {attendanceStats?.registeredRosterCount !== undefined && <p className="meta">
            {t("participationRegistered")} {attendanceStats.registeredRosterCount} · {t("participationExpected")} {attendanceStats.activeMemberCount} · {t("participationActual")} {attendanceStats.actualPresentCount} ({attendanceDate})
          </p>}
          <div className="attendance-kpi-strip">
            <article>
              <span>{t("participationRate")}</span>
              <strong>{displayAggregateTotals.possibleCount ? `${displayAggregateRate}%` : "—"}</strong>
              <small>{displayAggregateTotals.presentCount}/{t("uiTimes").replace("{count}", String(displayAggregateTotals.possibleCount))}</small>
            </article>
            <article>
              <span>{t("uiWithReason")}</span>
              <strong>{displayAggregateTotals.excusedCount}</strong>
              <small>{t("uiFiltered")}</small>
            </article>
            <article>
              <span>{t("atAbsent")}</span>
              <strong>{displayAggregateAbsentCount}</strong>
              <small>{t("uiMissing")}</small>
            </article>
            <article>
              <span>{t("uiSelectedGroups")}</span>
              <strong>{displayAggregateGroupStats.length}</strong>
              <small>{aggregateStatsEvents.length}{t("uiEvents")}</small>
            </article>
          </div>

            <article className="attendance-compare-card">
              <div className="panel-heading compact-heading">
                <h2>{t("uiCompare")}</h2>
                <span>{t("uiTop")} {t("uiGroupSuffix").replace("{count}", String(comparisonRows.length))}</span>
              </div>
              <div className="attendance-compare-list">
                {comparisonRows.map((group) => (
                  <button className="attendance-compare-row" key={group.id} type="button" onClick={() => setStatsGroupId(group.id)}>
                    <span>{group.id === "unassigned" ? t("uiUnassigned") : group.name}</span>
                    <div className="progress">
                      <span style={{ width: `${group.rate}%` }} />
                    </div>
                    <strong>{group.rate}%</strong>
                  </button>
                ))}
                {comparisonRows.length === 0 ? (
                  <article className="empty-table-state">
                    <strong>{t("uiNoGroups")}</strong>
                    <span>{t("uiBroadenFilters")}</span>
                  </article>
                ) : null}
              </div>
            </article>
        </section>
      </DisclosurePanel>
      </PageView>

      {canCreateEvents && <PageView view="attendance-create">
      <DisclosurePanel
        id="attendance-create"
        defaultOpen
        title={t("uiNewEvent")}
        meta={t("uiEventHint")}
      >
        <form action={createEventAction} className="member-form compact-form">
          <label>
            {t("uiDate")}
            <input name="eventDate" type="date" required />
          </label>
          <div className="event-create-note">
            <strong>{t("uiEventScope")}</strong>
            <span>{t("uiEventHelp")}</span>
          </div>
          <div className="form-actions full-width">
            <ActionMessage state={createEventState} />
            <button className="primary-button" type="submit" disabled={isCreatingEvent}>
              {t("uiCreate")}
            </button>
          </div>
        </form>
      </DisclosurePanel>
      </PageView>}

      <PageView view="attendance-checklist">
      <section className="panel attendance-checklist-panel" id="attendance-checklist">
        <div className={`attendance-check-toolbar ${attendanceCss.checkToolbar} ${attendanceCss.dateToolbar}`} lang={locale}>
          <div className={attendanceCss.dateField}>
            <div className={attendanceCss.dateNavigator}>
              <label className={attendanceCss.dateSelect} htmlFor="attendance-event-date">
                <CalendarDays size={20} aria-hidden />
                <select id="attendance-event-date" aria-label={t("atDate")} value={hasExplicitAttendanceSelection ? attendanceDate : ""}
                  onChange={(event) => selectAttendanceDate(event.target.value)}>
                  <option value="">{t("atChooseDate")}</option>
                  {datePickerOptions.map((date) => {
                    const hasUnread = eventsByDate.get(date)?.some(event => unreadAttendanceEventIds.has(event.id));
                    return <option key={date} value={date}>{hasUnread ? "● " : ""}{formatSessionDate(date)}</option>;
                  })}
                </select>
              </label>
              <button type="button" aria-label={t("atPreviousDate")} disabled={!previousAttendanceDate}
                onClick={() => selectAttendanceDate(previousAttendanceDate)}>
                <ChevronLeft size={17} aria-hidden />
              </button>
              <button type="button" aria-label={t("atNextDate")} disabled={!nextAttendanceDate}
                onClick={() => selectAttendanceDate(nextAttendanceDate)}>
                <ChevronRight size={17} aria-hidden />
              </button>
            </div>
          </div>
          {canManageAttendanceExtraCounts && !hasExplicitAttendanceSelection && !expandExtras
            ? <Link prefetch={false} className={attendanceCss.welcomeShortcut} href="/attendance?focus=extras">
                <UserPlus size={18} aria-hidden />{t("atExtra")}<ChevronRight size={17} aria-hidden />
              </Link>
            : extraCountsSection}
        </div>
        {!isWelcomeAttendanceOnly && attendanceEvents.length > 0 && <details className={attendanceCss.dateSearch}
          onToggle={event => setSessionMenuOpen(event.currentTarget.open)}>
          <summary>{t(hasExplicitAttendanceSelection ? "uiAtSessionSettings" : "atDateSearch")}<ChevronRight size={17} aria-hidden /></summary>
          <div className={`attendance-check-toolbar ${attendanceCss.checkToolbar}`}>
            <label>{t("atDateSearch")}
              <input type="search" placeholder={today.slice(0, 7)} value={eventSearchQuery} onChange={(event) => setEventSearchQuery(event.target.value)} />
            </label>
            {deleteScope !== "own" ? deleteButton :
              sessionMenuOpen && deleteButton && selectedAttendanceEvent && !eventPendingDelete && !isRefreshingRoster && (
                <StaffDeleteGate key={selectedAttendanceEvent.id} eventId={selectedAttendanceEvent.id}>
                  {deleteButton}
                </StaffDeleteGate>
              )}
          </div>
          {selectableDates.length > 0 && !filteredEventDateOptions.length &&
            <ListEmptyState inline message={t("uiNoDates")} />}
        </details>}
        {!isWelcomeAttendanceOnly && hasExplicitAttendanceSelection && (
          <div className={`attendance-check-toolbar ${attendanceCss.rosterSearch}`} lang={locale}>
            {attendanceGroupOptions.length > 1 && (
              <label>
                <span className={attendanceCss.filterLabel}>{t("atGroupFilter")}</span>
                <select value={attendanceGroupId} onChange={(event) => setAttendanceGroupId(event.target.value)}>
                  {attendanceGroupOptions.map(({ id, name }) => <option key={id} value={id}>{id === "all" ? t("atAllGroups") : name}</option>)}
                </select>
              </label>
            )}
            <input type="search" aria-label={t("atMemberSearch")} value={attendanceSearchQuery}
              onChange={(event) => setAttendanceSearchQuery(event.target.value)} placeholder={t("atMemberSearchHint")} />
          </div>
        )}
        {!isWelcomeAttendanceOnly && hasExplicitAttendanceSelection ? (
          <div className="attendance-check-controls">
            {noRosterMatches && <ListEmptyState inline message={t("atRosterEmpty")} />}
            <div className="segmented">
              {(["all", "unrecorded", "present", "absent", "excused"] as const).map((filter) => (
                <button
                  className={`segment ${attendanceFilter === filter ? "active" : ""}`}
                  aria-pressed={attendanceFilter === filter}
                  key={filter}
                  onClick={() => setAttendanceFilter(filter)}
                  type="button"
                >
                  {t(filter === "all" ? "atAll" : filter === "unrecorded" ? "uiAtUnrecorded" : checkStatusLabels[filter])}
                </button>
              ))}
            </div>
            {rosterRefresh}
            {attendanceOverviewEvents.length > 0 && <p className="attendance-unrecorded-count" role="status">{t("uiAtUnrecordedHint").replace("{count}", String(unrecordedCount))}</p>}
          </div>
        ) : null}
        {!welcomeDesk && attendanceEvents.length === 0 ? (
          <article className="empty-table-state attendance-empty-state">
            <strong>{t("uiEmptyEvents")}</strong>
            <span>{t("uiEventStart")}</span>
          </article>
        ) : null}
        {!sessionMenuOpen && selectableDates.length > 0 && filteredEventDateOptions.length === 0 ? (
          <article className="empty-table-state attendance-empty-state">
            <strong>{t("uiNoDates")}</strong>
            <span>{t("uiDifferentDate")}</span>
          </article>
        ) : null}
        {!isWelcomeAttendanceOnly && !hasExplicitAttendanceSelection && filteredEventDateOptions.length > 0 ? (
          <section className={attendanceCss.sessionList} lang={locale}>
            <h2>{t(dateQuery ? "atDateResults" : "atSessions")}</h2>
            {filteredEventDateOptions.slice(0, 5).map(date => (
              <button key={date} type="button" onClick={() => selectAttendanceDate(date)}>
                <time dateTime={date}>{formatSessionDate(date)}</time>
                <span>{eventsByDate.get(date)?.map(event => attendanceEventLabel(event.title,t)).join(" · ")}</span>
                <ChevronRight size={17} aria-hidden />
              </button>
            ))}
          </section>
        ) : null}
        {!isWelcomeAttendanceOnly && hasExplicitAttendanceSelection && attendanceOverviewEvents.length > 0 ? (
          <section className={attendanceCss.roster} aria-label={overviewGroupName + " · " + t("attendance")} lang={locale}>
            <p className={attendanceCss.rosterHeading}>
              <strong>{overviewGroupName}</strong>
              {attendanceOverviewStats.map(({ event, presentCount, expectedCount, expectedPresent }) => (
                <span key={event.id}>{attendanceEventLabel(event.title, t)} · {t("participationActual")} {presentCount} · {t("participationExpected")} {expectedPresent}/{expectedCount}</span>
              ))}
            </p>
            <div
              className={`group-attendance-snapshot-grid ${attendanceOverviewEvents.length > 1 ? "two-events" : "single-event"} ${hasCombinedAttendance ? "combined-events" : ""}`}
            >
              <div className="snapshot-grid-row snapshot-grid-header">
                <div className="snapshot-grid-head member-name">{t("atName")}</div>
                <div className={attendanceCss.statusColumns}>
                  {attendanceOverviewEvents.map((event) => (
                    <div className="snapshot-grid-head" key={event.id}>
                      {event.title === "주일 예배" ? t("atWorshipShort") : attendanceEventLabel(event.title, t)}
                    </div>
                  ))}
                  {hasCombinedAttendance && <div className="snapshot-grid-head">{t("atBoth")}</div>}
                </div>
              </div>
              {filteredOverviewRows.map(({ member, missedCount, presentCount, statuses, bothPresent }) => (
                <div
                  className={`snapshot-grid-row snapshot-member-row ${missedCount === 0 && presentCount > 0 ? "all-present" : ""}`}
                  key={member.id}
                >
                  <AttendanceMemberTrigger className="snapshot-member-name" member={member} events={attendanceEvents}
                    selected={attendanceOverviewEvents} end={recentThrough}
                    onOpen={() => setAttendanceMemberModal({ memberId: member.id, mode: "menu" })} />
                  <div className={attendanceCss.statusColumns}>
                    {statuses.map(({ event, status }) => (
                      <AttendanceStatusButton key={event.id} memberName={member.displayName} event={event} status={status}
                        className={`snapshot-status snapshot-status-button ${status}`} unrecorded={unrecorded(member,event)} expected={expectsAttendance(member, event.eventDate)} canChange={canManageAttendance}
                        pending={pendingAttendanceMembers.has(member.id) || isRefreshingRoster}
                        onOpenReason={() => setAttendanceMemberModal({ memberId: member.id, mode: "menu", focusEventId: event.id })}
                        onToggle={() => handleToggleAttendanceEvent(member, event, status !== "present")} />
                    ))}
                    {hasCombinedAttendance && (
                      <button type="button"
                        className={`snapshot-status snapshot-status-button ${attendanceCss.statusButton} ${bothPresent ? "present" : "absent"}`}
                        data-attendance-status={bothPresent ? "present" : undefined}
                        aria-label={member.displayName + " · " + t(bothPresent ? "atUnmarkBoth" : "atMarkBoth")}
                        title={t(bothPresent ? "atUnmarkBoth" : "atMarkBoth")}
                        aria-pressed={bothPresent}
                        disabled={!canManageAttendance || pendingAttendanceMembers.has(member.id) || isRefreshingRoster}
                        aria-busy={pendingAttendanceMembers.has(member.id)}
                        onClick={() => handleToggleBothAttendance(member, !bothPresent)}>
                        {bothPresent
                          ? <Undo2 size={22} strokeWidth={2.5} aria-hidden />
                          : <CheckCheck size={22} strokeWidth={2.5} aria-hidden />}
                      </button>
                    )}
                  </div>
                </div>
              ))}
              {!noRosterMatches && filteredOverviewRows.length === 0 ? (
                <div className="snapshot-empty-row">
                  {t("atRosterEmpty")}
                </div>
              ) : null}
            </div>
          </section>
        ) : null}
        {!isWelcomeAttendanceOnly && hasExplicitAttendanceSelection && attendanceOverviewEvents.length === 0 ? (
        <div className="attendance-check-list">
          {attendanceMembers.map((member) => {
            const status = getMemberAttendanceStatus(member, attendanceEventId);
            return (
              <AttendanceRow
                attendanceEvents={sameDateEvents}
                historyEvents={attendanceEvents}
                historyEnd={recentThrough}
                canManageAttendance={canManageAttendance}
                isPending={pendingAttendanceMembers.has(member.id) || isRefreshingRoster}
                key={member.id}
                member={member}
                onOpen={(focusEventId) => setAttendanceMemberModal({ memberId: member.id, mode: "menu", focusEventId })}
                onToggleEvent={(event, nextPresent) => handleToggleAttendanceEvent(member, event, nextPresent)}
                status={status}
              />
            );
          })}
          {!noRosterMatches && attendanceMembers.length === 0 ? (
            <article className="empty-table-state attendance-empty-state">
              <strong>{t("uiNoVisibleMembers")}</strong>
              <span>{t("uiAdjustSearch")}</span>
            </article>
          ) : null}
        </div>
        ) : null}
      </section>
      </PageView>
      </div>
      </PageViews>
    </>
  );
}

function AttendanceReasonModal({
  member,
  attendanceDate,
  attendanceEvents,
  focusEventId,
  canManageAttendance,
  onBack,
  onClose,
}: {
  member: Member;
  attendanceDate: string;
  attendanceEvents: AttendanceEvent[];
  focusEventId?: string;
  canManageAttendance: boolean;
  onBack: () => void;
  onClose: () => void;
}) {
  const [reasonState, reasonAction, isSavingReason] = useActionState(async (previous: ActionState, data: FormData) => {
    try {
      return await updateAttendanceReason(previous, data);
    } catch {
      return { ok: false, message: "network" };
    }
  }, initialActionState);
  const [, submitReason] = useTransition();
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (reasonState.ok) onClose();
  }, [onClose, reasonState.ok]);

  return (
    <dialog ref={dialog} className={attendanceCss.dialog} aria-labelledby="attendance-reason-modal-title" lang={locale} onClose={onClose}
      onClick={(event) => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={attendanceCss.dialogBody}>
        <div className="panel-heading compact-heading">
          <div>
            <p className="eyebrow">{t("atEditReason")}</p>
            <h2 id="attendance-reason-modal-title"><MemberName id={member.id} name={member.displayName} /></h2>
            <p className="meta">{member.groupName}</p>
          </div>
          <button className="secondary-button table-action" type="button" onClick={() => dialog.current?.close()}>
            {t("atClose")}
          </button>
        </div>
        {attendanceEvents.length > 0 ? (
          <form className="reason-form attendance-modal-reason-form" onSubmit={(event) => {
            // React form actions reset uncontrolled fields even for a returned { ok: false }.
            event.preventDefault();
            if (isSavingReason || !canManageAttendance) return;
            const data = new FormData(event.currentTarget);
            submitReason(() => reasonAction(data));
          }}>
            <fieldset disabled={!canManageAttendance || isSavingReason} className={attendanceCss.reasonFields}>
              <AttendanceReasonFields key={member.id + attendanceDate} member={member} attendanceDate={attendanceDate} events={attendanceEvents}
                focusEventId={focusEventId} />
            </fieldset>
            {!isSavingReason && !reasonState.ok && reasonState.message &&
              <p role="alert" className="action-message error">{t(
                reasonState.message === "attendance_denied" ? "atReasonDenied" : "atReasonFailed"
              )}</p>}
            <div className="attendance-member-modal-actions">
              <button className="secondary-button" type="button" onClick={onBack}>
                {t("atBack")}
              </button>
              <button className="primary-button" type="submit" disabled={!canManageAttendance || isSavingReason}>
                {t("atSave")}
              </button>
            </div>
          </form>
        ) : (
          <article className="empty-table-state">
            <strong>{t("atMissingEvent")}</strong>
          </article>
        )}
      </div>
    </dialog>
  );
}

function GroupMembersModal({
  groups,
  bulkMembers,
  canDeleteGroups,
  canManageGroups,
  deleteGroupState,
  group,
  groupLeaderOptions,
  isDeletingGroup,
  isRenamingGroup,
  isUpdatingGroup,
  lastDeletedGroupId,
  lastRenamedGroupId,
  lastUpdatedGroupId,
  members,
  onClose,
  onMemberNavigate,
  renameGroupAction,
  renameGroupState,
  setGroupPendingDelete,
  setLastRenamedGroupId,
  setLastUpdatedGroupId,
  updateGroupAction,
  updateGroupState,
}: {
  groups: Group[];
  bulkMembers: Member[];
  canDeleteGroups: boolean;
  canManageGroups: boolean;
  deleteGroupState: ActionState;
  group: Group;
  groupLeaderOptions: Member[];
  isDeletingGroup: boolean;
  isRenamingGroup: boolean;
  isUpdatingGroup: boolean;
  lastDeletedGroupId: string | null;
  lastRenamedGroupId: string | null;
  lastUpdatedGroupId: string | null;
  members: Member[];
  onClose: () => void;
  onMemberNavigate: (href: string) => void;
  renameGroupAction: (payload: FormData) => void;
  renameGroupState: ActionState;
  setGroupPendingDelete: (group: Group) => void;
  setLastRenamedGroupId: (id: string) => void;
  setLastUpdatedGroupId: (id: string) => void;
  updateGroupAction: (payload: FormData) => void;
  updateGroupState: ActionState;
}) {
  const { t } = useLanguage();
  const sortedMembers = [...members].sort((a, b) => a.name.localeCompare(b.name));

  return (
    <div className="confirm-modal-backdrop" role="presentation" onClick={onClose}>
      <div
        aria-labelledby="group-members-modal-title"
        aria-modal="true"
        className="confirm-modal group-members-modal"
        role="dialog"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="panel-heading compact-heading group-modal-heading">
          <div>
            <h2 id="group-members-modal-title">{group.name}</h2>
            <p className="meta">{t("uiLeader")} {group.leaderMemberId ? <MemberName id={group.leaderMemberId} name={group.leaderName} /> : t("uiUnassigned")} · {t("uiCountSuffix").replace("{count}", String(sortedMembers.length))}</p>
          </div>
          <EditorCloseButton onClick={onClose} />
        </div>
        <details className="group-modal-disclosure" open={!canManageGroups}>
          <summary>{t("uiRoster")} <span>{t("uiCountSuffix").replace("{count}", String(sortedMembers.length))}</span></summary>
        <div className="group-modal-member-list">
          {sortedMembers.map((member) => (
            <article className="group-modal-member-row" key={member.id}>
              <div className="person-block">
                <strong><MemberName id={member.id} name={member.displayName} /></strong>
                <span>
                  {t(roleViewLabels[member.role])} · {memberCategory(statusLabels[member.status], t)}
                </span>
              </div>
              <Link className="secondary-button table-action" href={`/members/${member.id}?from=groups`} onNavigate={() => onMemberNavigate(`/members/${member.id}`)}>
                {t("uiViewDetails")}
              </Link>
            </article>
          ))}
          {sortedMembers.length === 0 ? (
            <article className="empty-table-state">
              <strong>{t("uiEmptyGroup")}</strong>
              <span>{t("uiAssignHint")}</span>
            </article>
          ) : null}
        </div>
        </details>
        {canManageGroups ? (
          <div className="group-modal-admin-tools">
            <GroupBulkAssignment group={group} groups={groups} members={bulkMembers} />
            <EditableForm busy={isRenamingGroup || isDeletingGroup}
              menuActions={canDeleteGroups ? <button className="danger-text-button" type="button" onClick={() => { onClose(); setGroupPendingDelete(group); }}><Trash2 size={17} aria-hidden="true" />{t("editDeleteLabel")}</button> : null}
              action={renameGroupAction}
              className="management-form group-rename-form"
              onSubmit={() => setLastRenamedGroupId(group.id)}
            >
              <input name="id" type="hidden" value={group.id} />
              <label>
                {t("uiRenameGroup")}
                <input name="name" required defaultValue={group.name} />
              </label>
              <div className="form-actions">
                {lastRenamedGroupId === group.id ? <ActionMessage state={renameGroupState} /> : null}
                <button className="secondary-button" type="submit" disabled={isRenamingGroup}>
                  {t("uiRename")}
                </button>
              </div>
            </EditableForm>
            <EditableForm busy={isUpdatingGroup}
              action={updateGroupAction}
              className="management-form group-edit-form"
              onSubmit={() => setLastUpdatedGroupId(group.id)}
            >
              <input name="id" type="hidden" value={group.id} />
              <input name="name" type="hidden" value={group.name} />
              <label>
                {t("uiLeader")}
                <select name="leaderMemberId" defaultValue={group.leaderMemberId ?? ""}>
                  <option value="">{t("uiUnassigned")}</option>
                  {groupLeaderOptions.map((member) => (
                    <option key={member.id} value={member.id}>
                      {member.displayName} · {member.groupName}
                    </option>
                  ))}
                </select>
              </label>
              {lastUpdatedGroupId === group.id ? <ActionMessage state={updateGroupState} /> : null}
              <button className="secondary-button" type="submit" disabled={isUpdatingGroup}>
                {t("uiSaveLeader")}
              </button>
            </EditableForm>
          </div>
        ) : null}
        {canDeleteGroups ? (
          <div className="group-modal-delete-row">
            {!canManageGroups ? <EditOptions disabled={isDeletingGroup}><button className="danger-text-button" type="button" onClick={() => { onClose(); setGroupPendingDelete(group); }}><Trash2 size={17} aria-hidden="true" />{t("editDeleteLabel")}</button></EditOptions> : null}
            {lastDeletedGroupId === group.id ? <ActionMessage state={deleteGroupState} /> : null}
          </div>
        ) : null}
      </div>
    </div>
  );
}

function AttendanceRow({
  member,
  attendanceEvents,
  historyEvents,
  historyEnd,
  canManageAttendance,
  isPending,
  onOpen,
  onToggleEvent,
  status,
}: {
  member: Member;
  attendanceEvents: AttendanceEvent[];
  historyEvents: AttendanceEvent[];
  historyEnd: string;
  canManageAttendance: boolean;
  isPending: boolean;
  onOpen: (focusEventId?: string) => void;
  onToggleEvent: (event: AttendanceEvent, nextPresent: boolean) => void;
  status: AttendanceStatus;
}) {
  return (
    <article className={`attendance-row attendance-card ${status}`}>
      <div className="person-block">
        <AttendanceMemberTrigger member={member} events={historyEvents} selected={attendanceEvents}
          end={historyEnd} onOpen={onOpen} className="secondary-button" />
        <span>{member.groupName}</span>
      </div>
      <div className="attendance-actions attendance-type-actions">
        {attendanceEvents.map((event) => {
          const eventStatus = getMemberAttendanceStatus(member, event.id);
          return (
            <div className={`attendance-type-action ${eventStatus}`} key={event.id}>
              <div className="attendance-type-action-main">
                <AttendanceStatusButton memberName={member.displayName} event={event} status={eventStatus} expected={expectsAttendance(member, event.eventDate)} unrecorded={!member.attendanceHistory.some(record => record.eventId === event.id)} showEvent
                  className={`attendance-toggle ${eventStatus}`} canChange={canManageAttendance} pending={isPending}
                  onOpenReason={() => onOpen(event.id)} onToggle={() => onToggleEvent(event, eventStatus !== "present")} />
              </div>
            </div>
          );
        })}
      </div>
    </article>
  );
}

function getMemberAttendanceStatus(member: Member, eventId?: string): AttendanceStatus {
  const currentRecord = member.attendanceHistory.find((record) => record.eventId === eventId);
  if (currentRecord?.status === "present") return "present";
  if (currentRecord?.status === "excused") return "excused";

  return "absent";
}

function isPresentForAnyEvent(member: Member, eventIds: string[]) {
  return getMemberAttendanceStatusForAnyEvent(member, eventIds) === "present";
}

function getMemberAttendanceStatusForAnyEvent(member: Member, eventIds: string[]): AttendanceStatus {
  const eventIdSet = new Set(eventIds);
  let hasExcused = false;
  for (const record of member.attendanceHistory) {
    if (!eventIdSet.has(record.eventId)) continue;
    if (record.status === "present") return "present";
    if (record.status === "excused") hasExcused = true;
  }
  return hasExcused ? "excused" : "absent";
}

function buildAggregateAttendanceStat(
  eventType: string,
  id: string,
  name: string,
  members: Member[],
  eventIds: Map<string, string>,
) {
  const possibleCount = [...eventIds.values()].reduce((sum,date) => sum + members.filter(member => expectsAttendance(member, date)).length, 0);
  let presentCount = 0;
  let excusedCount = 0;

  for (const member of members) {
    for (const record of member.attendanceHistory) {
      if (!eventIds.has(record.eventId) || !expectsAttendance(member, eventIds.get(record.eventId))) continue;
      if (record.status === "present") presentCount += 1;
      if (record.status === "excused") excusedCount += 1;
    }
  }

  return {
    eventType,
    id,
    name,
    memberCount: members.length,
    possibleCount,
    presentCount,
    excusedCount,
    rate: possibleCount ? Math.round((presentCount / possibleCount) * 100) : 0,
  };
}

function updateLocalAttendanceHistory({
  attendanceDate,
  attendanceTitle,
  eventId,
  history,
  nextPresent,
  preserveReason = true,
}: {
  attendanceDate: string;
  attendanceTitle: string;
  eventId: string;
  history: Member["attendanceHistory"];
  nextPresent: boolean;
  preserveReason?: boolean;
}) {
  const currentRecord = history.find((record) => record.eventId === eventId);
  const nextStatus: AttendanceStatus = nextPresent
    ? "present"
    : preserveReason && (currentRecord?.note || currentRecord?.excuseStartDate || currentRecord?.excuseEndDate)
      ? "excused"
      : "absent";
  const nextRecord = {
    eventId,
    eventDate: currentRecord?.eventDate || attendanceDate,
    title: currentRecord?.title || attendanceTitle,
    status: nextStatus,
    note: currentRecord?.note ?? "",
    excuseStartDate: currentRecord?.excuseStartDate ?? "",
    excuseEndDate: currentRecord?.excuseEndDate ?? "",
  };

  return currentRecord ? history.map((record) => (record.eventId === eventId ? nextRecord : record)) : [nextRecord, ...history];
}

export function PermissionAccounts({ user, members, groups, memberLinkRequests = [], deletedAuthUsers = [], unregistered }: AppDataProps & { unregistered: ReactNode }) {
  const [modes, setModes] = useState<Record<string, string>>({});
  const { t, locale } = useLanguage();
  const [approveState, approveAction, isApprovingRequest] = useActionState(approveMemberLinkRequest, initialActionState);
  const [rejectState, rejectAction, isRejectingRequest] = useActionState(rejectMemberLinkRequest, initialActionState);
  const [reopenState, reopenAction, isReopeningRequest] = useActionState(reopenMemberLinkRequest, initialActionState);
  const [restoreState, restoreAction, isRestoringDeletedUser] = useActionState(restoreDeletedAuthUser, initialActionState);
  const canManageRoles = hasPermission(user.role, "roles:manage");
  const pendingLinkRequests = memberLinkRequests.filter(isActionableLinkRequest)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  const rejectedLinkRequests = memberLinkRequests
    .filter((request) => request.status === "rejected" && request.requesterStatus !== "inactive")
    .slice(0, 10);
  if (!canManageRoles) return null;
  const unlinkedActiveMembers = members.filter(member =>
    !member.authUserId && member.status !== "inactive" && !isMergedPlaceholderMember(member) &&
    (member.role !== "owner" || user.role === "owner")
  ).sort((a,b) => a.name.localeCompare(b.name));

  return (
    <>
      <PageView view="link-requests">
      <section className="panel form-panel link-request-section" id="link-requests">
        <div className="panel-heading link-request-heading">
          <div>
            <h2>{t("uiLinkRequests")}</h2>
            <p className="meta">{t("uiLinkHelp")}</p>
          </div>
          <span className={`request-count-pill ${pendingLinkRequests.length > 0 ? "active" : ""}`}>
            {pendingLinkRequests.length}{t("uiPendingCount")}
          </span>
        </div>
        <div className="role-management-list">
          {pendingLinkRequests.map((request) => (
            <article className="link-request-card" key={request.id}>
              <div className="link-request-layout">
                <div className="link-request-summary">
                  <span className="status-pill">{t("uiRequester")}</span>
                  <strong>{request.requesterMemberId && (request.requesterStatus === "active" || request.requesterStatus === "care")
                    ? <MemberName id={request.requesterMemberId} name={request.requesterName} /> : request.requesterName}</strong>
                  <span>{request.requesterEmail || t("uiNoEmail")}</span>
                  <time dateTime={request.createdAt}>{new Date(request.createdAt).toLocaleString(locale === "en" ? "en-US" : "ko-KR", { hour12: true })}</time>
                  {request.note ? <p>{t("uiNotePrefix")} {request.note}</p> : null}
                </div>
                <div className="link-request-workspace">
                  {request.targetMemberId && <div className="link-request-target">
                    <div className="person-block">
                      <strong>{t("uiNeedsAdmin")}</strong>
                      <span>
                        {t("uiRequestedMember")} <MemberName id={request.targetMemberId} name={request.targetName} />
                        {request.targetEmail ? ` · ${request.targetEmail}` : t("uiEmailMissing")}
                      </span>
                    </div>
                    <strong>{t("uiChangeTarget")}</strong>
                  </div>}
                  <div className="link-request-resolution">
                    <label>
                      {t("uiMethod")}
                      <select name="createTargetMode" value={modes[request.id] ?? "existing"}
                        onChange={event => {
                          const mode = event.currentTarget.value;
                          setModes(previous => ({ ...previous, [request.id]: mode }));
                        }} form={`approve-link-request-${request.id}`} disabled={!canManageRoles}>
                        <option value="existing">{t("uiLinkExisting")}</option>
                        <option value="new">{t("uiCreateLinked")}</option>
                        {!request.targetMemberId && <option value="ministry">{t("uiApproveMinistry")}</option>}
                      </select>
                    </label>
                    {modes[request.id] === "ministry" ? <>
                      <label>
                        {t("uiTeamDisplayName")}
                        <input name="newMemberName" form={`approve-link-request-${request.id}`} required maxLength={80} disabled={!canManageRoles} />
                      </label>
                      <p className="meta full-width">{t("uiMinistryApproval")}</p>
                    </> : <>
                      {modes[request.id] === "new" ? (
                        <div className="new-member-inline-fields">
                          <label>
                            {t("uiNewName")}
                            <input
                              name="newMemberName"
                              form={`approve-link-request-${request.id}`}
                              placeholder={request.requesterName}
                              disabled={!canManageRoles}
                            />
                          </label>
                          <label>
                            {t("uiEmail")}
                            <input
                              name="newMemberEmail"
                              form={`approve-link-request-${request.id}`}
                              placeholder={request.requesterEmail || t("uiOptional")}
                              disabled={!canManageRoles}
                            />
                          </label>
                          <label>
                            {t("uiPhoneNumber")}
                            <input
                              name="newMemberPhone"
                              form={`approve-link-request-${request.id}`}
                              placeholder={t("uiOptional")}
                              disabled={!canManageRoles}
                            />
                          </label>
                          <label>
                            {t("uiGroup")}
                            <select name="newMemberGroupId" form={`approve-link-request-${request.id}`} disabled={!canManageRoles}>
                              <option value="">{t("uiUnassigned")}</option>
                              {groups.map((group) => (
                                <option key={group.id} value={group.id}>
                                  {group.name}
                                </option>
                              ))}
                            </select>
                          </label>
                        </div>
                      ) : (
                        <label>
                          {t("uiTargetMember")}
                          <select
                            name="targetMemberId"
                            form={`approve-link-request-${request.id}`}
                            defaultValue={request.targetMemberId ?? ""}
                            disabled={!canManageRoles}
                          >
                            <option value="">{t("uiSelect")}</option>
                            {unlinkedActiveMembers.map((member) => (
                              <option key={member.id} value={member.id}>
                                {member.displayName} · {member.groupName} · {member.email || t("uiNoEmail")}
                              </option>
                            ))}
                          </select>
                        </label>
                      )}
                      <label className="toggle-field full-width">
                        <input name="isTestAccount" type="checkbox" form={`approve-link-request-${request.id}`} disabled={!canManageRoles} />
                        {t("uiApproveTest")}
                      </label>
                    </>}
                  </div>
                  <div className="request-actions">
                    <form action={approveAction} id={`approve-link-request-${request.id}`}>
                      <input name="id" type="hidden" value={request.id} />
                      <button className="primary-button" type="submit" disabled={!canManageRoles || isApprovingRequest}>
                        {t("uiApprove")}
                      </button>
                    </form>
                    <form action={rejectAction}>
                      <input name="id" type="hidden" value={request.id} />
                      <button className="danger-button" type="submit" disabled={!canManageRoles || isRejectingRequest}>
                        {t("uiReject")}
                      </button>
                    </form>
                  </div>
                </div>
              </div>
            </article>
          ))}
          {pendingLinkRequests.length === 0 ? (
            <article className="request-empty-state">
              <span className="request-empty-mark" aria-hidden="true" />
              <div className="person-block">
                <strong>{t("uiNoRequests")}</strong>
                <span>{t("uiRequestHint")}</span>
              </div>
            </article>
          ) : null}
        </div>
        <ActionMessage state={approveState} />
        <ActionMessage state={rejectState} />
        {rejectedLinkRequests.length > 0 ? (
          <div className="review-queue">
            <div className="panel-heading compact-heading">
              <div>
                <h3>{t("uiReviewDeclined")}</h3>
                <p className="meta">{t("uiReviewHelp")}</p>
              </div>
              <span>{t("uiRecordCount").replace("{count}", String(rejectedLinkRequests.length))}</span>
            </div>
            <div className="role-management-list">
              {rejectedLinkRequests.map((request) => (
                <article className="definition-row rejected-review-row" key={request.id}>
                  <div className="person-block">
                    <strong>{request.requesterMemberId && (request.requesterStatus === "active" || request.requesterStatus === "care")
                    ? <MemberName id={request.requesterMemberId} name={request.requesterName} /> : request.requesterName}</strong>
                    <span>
                      {request.requesterEmail || t("uiNoEmail")} {t("uiDeclinedOn")}{" "}
                      {request.resolvedAt ? new Date(request.resolvedAt).toLocaleString(locale === "en" ? "en-US" : "ko-KR", { hour12: true }) : t("uiNoRecord")}
                    </span>
                    <span>
                      {t("uiTarget")} {request.targetMemberId ? <MemberName id={request.targetMemberId} name={request.targetName} /> : request.targetName}
                      {request.note ? ` · ${t("uiNotePrefix")} ${request.note}` : ""}
                    </span>
                  </div>
                  <form action={reopenAction}>
                    <input name="id" type="hidden" value={request.id} />
                    <button className="secondary-button" type="submit" disabled={!canManageRoles || isReopeningRequest}>
                      {t("uiReconsider")}
                    </button>
                  </form>
                </article>
              ))}
            </div>
            <ActionMessage state={reopenState} />
          </div>
        ) : null}
      </section>
      {unregistered}
      </PageView>

      <PageView view="deleted-account-restore">
      <section className="panel form-panel" id="deleted-account-restore">
        <div className="panel-heading">
          <div>
            <h2>{t("uiRecovery")}</h2>
            <p className="meta">{t("uiRecoveryHelp")}</p>
          </div>
          <span>{t("uiRecordCount").replace("{count}", String(deletedAuthUsers.length))}</span>
        </div>
        <div className="role-management-list">
          {deletedAuthUsers.map((deletedUser) => (
            <article className="definition-row" key={deletedUser.authUserId}>
              <div className="person-block">
                <strong>{deletedUser.deletedMemberName}</strong>
                <span>
                  {deletedUser.deletedMemberEmail || t("uiNoEmail")} {t("uiDeletedOn")}{" "}
                  {deletedUser.deletedAt ? new Date(deletedUser.deletedAt).toLocaleString(locale === "en" ? "en-US" : "ko-KR", { hour12: true }) : t("uiNoRecord")}
                </span>
                <span>
                  {t("uiRequestedOn")} {deletedUser.restoreRequestedAt ? new Date(deletedUser.restoreRequestedAt).toLocaleString(locale === "en" ? "en-US" : "ko-KR", { hour12: true }) : t("uiNoRecord")}
                </span>
                {deletedUser.restoreRequestNote ? <span>{t("uiNotePrefix")} {deletedUser.restoreRequestNote}</span> : null}
                <span>
                  {deletedUser.restoreData
                    ? t("uiRecoverable")
                    : t("uiUnblockOnly")}
                </span>
              </div>
              <form action={restoreAction} onSubmit={event => { if (!window.confirm([deletedUser.deletedMemberName + " · " + (deletedUser.deletedMemberEmail || t("uiNoEmail")), t("uiRestoreQuestion")].join("\n"))) event.preventDefault(); }}>
                <input name="authUserId" type="hidden" value={deletedUser.authUserId} />
                <button className="secondary-button" type="submit" disabled={!canManageRoles || isRestoringDeletedUser}>
                  {t("uiRestore")}
                </button>
              </form>
            </article>
          ))}
          {deletedAuthUsers.length === 0 ? (
            <article className="request-empty-state">
              <span className="request-empty-mark" aria-hidden="true" />
              <div className="person-block">
                <strong>{t("uiNoRecoveries")}</strong>
                <span>{t("uiRecoveryHint")}</span>
              </div>
            </article>
          ) : null}
        </div>
        <ActionMessage state={restoreState} />
      </section>
      </PageView>


    </>
  );
}

function ActionMessage({ state }: { state: ActionState }) {
  const { t } = useLanguage();
  if (!state.message) return null;

  return (
    <p className={`action-message ${state.ok ? "success" : "error"}`} role="status">
      {actionNotice(state.message, t)}
    </p>
  );
}

function BaptismStatusSelect({ value, disabled }: { value: unknown; disabled: boolean }) {
  const { t } = useLanguage();
  const normalizedValue = normalizeBaptismStatus(value);

  return (
    <select name="baptismStatus" defaultValue={normalizedValue} disabled={disabled}>
      <option value="">{t("uiUnspecified")}</option>
      {baptismStatusOptions.map((option) => (
        <option key={option} value={option}>
          {memberCategory(option, t)}
        </option>
      ))}
    </select>
  );
}

function EmptyMemberDetailPreview({ groups }: { groups: Group[] }) {
  const { t } = useLanguage();
  return (
    <form className="management-form" aria-label={t("uiDetailPreview")}>
      <label>
        {t("uiName")}
        <input placeholder={t("uiFullExample")} disabled />
      </label>
      <label>
        {t("uiEmail")}
        <input type="email" placeholder={t("uiUnspecified")} disabled />
      </label>
      <label>
        {t("uiPhone")}
        <input placeholder={t("uiUnspecified")} disabled />
      </label>
      <label>
        {t("uiGroup")}
        <select defaultValue="" disabled>
          <option value="">{t("uiUnassigned")}</option>
          {groups.map((group) => (
            <option key={group.id} value={group.id}>
              {group.name}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("uiRole")}
        <select defaultValue="member" disabled>
          {Object.entries(roleLabels).map(([role]) => (
            <option key={role} value={role}>
              {t(roleViewLabels[role as Role])}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("uiStatus")}
        <select defaultValue="active" disabled>
          <option value="active">{t("uiActive")}</option>
          <option value="new">{t("uiNewcomer")}</option>
          <option value="care">{t("uiCare")}</option>
          <option value="inactive">{t("uiInactive")}</option>
        </select>
      </label>
      <label>
        {t("uiAddress")}
        <input placeholder={t("uiUnspecified")} disabled />
      </label>
      <label>
        {t("uiBaptism")}
        <BaptismStatusSelect value="" disabled />
      </label>
      <label className="full-width">
        {t("uiCustomNote")}
        <textarea placeholder={t("uiUnspecified")} disabled />
      </label>
      <div className="form-actions full-width">
        <button className="primary-button" type="button" disabled>
          {t("uiSave")}
        </button>
      </div>
    </form>
  );
}

function PageHeader({
  eyebrow,
  title,
  user,
  children,
  compactActions = false,
}: {
  eyebrow: string;
  title: string;
  user: Pick<AppUser, "name" | "role"> | null;
  children?: ReactNode;
  compactActions?: boolean;
}) {
  const { locale, t } = useLanguage();
  return (
    <header className={`topbar workspace-heading${compactActions ? " compact-page-toolbar" : ""}`}>
      <div className="topbar-title-group">
        <span className="ui-emoji page-title-emoji" aria-hidden="true">
          {getPageEmoji(title)}
        </span>
        <div>
          <p className="eyebrow">{eyebrow}</p>
          <h1>{title}<TitleHelp /></h1>
          {user ? <p className="meta">
            <MemberName name={user.name} /> · {locale === "en" ? t(roleViewLabels[user.role]) : `${roleLabels[user.role]} 권한`}
          </p> : null}
        </div>
      </div>
      {children ? <div className="topbar-actions">{children}</div> : null}
    </header>
  );
}

function GroupSummaryPanel({ summaries }: Pick<OperationsOverview, "summaries">) {
  const { t } = useLanguage();
  return (
    <section className="panel" id="group-summary">
      <div className="panel-heading">
        <h2>{t("uiGroupSummary")}</h2>
        <span>{t("uiRates")}</span>
      </div>
      <div className="group-summary">
        {summaries.map(group => (
          <article className="summary-row group-attendance-summary-row" key={group.id}>
            <div className="person-block">
              <strong>{group.name}</strong>
              <span>{t("uiLeader")} {group.hasLeader ? <MemberName name={group.leaderName} /> : t("uiUnassigned")} · {t("uiCountSuffix").replace("{count}", String(group.memberCount))}</span>
            </div>
            <div className="group-attendance-metrics">
              <DashboardGroupRate label={t("uiRecentWorship")} value={group.latestWorshipRate} />
              <DashboardGroupRate label={t("uiAvgWorship")} value={group.averageWorshipRate} />
              <DashboardGroupRate label={t("uiRecentGroup")} value={group.latestGroupMeetingRate} />
              <DashboardGroupRate label={t("uiAvgGroup")} value={group.averageGroupMeetingRate} />
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
function DashboardGroupRate({ label, value }: { label: string; value: number | null }) {
  return (
    <span className={`dashboard-rate-pill ${value !== null && value >= 70 ? "strong" : ""}`}>
      <small>{label}</small>
      <strong>{value === null ? "-" : `${value}%`}</strong>
    </span>
  );
}

const roleLabels: Record<Role, string> = {
  owner: "최고 관리자",
  admin: "관리자",
  leader: "리더",
  staff: "순장",
  assistant: "부순장",
  welcome: "웰컴팀",
  member: "멤버",
};


function getAssignableRoleEntries(actorRole: Role): Array<[Role, string]> {
  const entries = Object.entries(roleLabels) as Array<[Role, string]>;
  if (actorRole === "owner") return entries;
  if (actorRole === "admin") return entries.filter(([role]) => role !== "owner");
  if (actorRole === "leader" || actorRole === "staff") {
    return entries.filter(([role]) => role === "assistant" || role === "member");
  }
  return entries.filter(([role]) => role === actorRole);
}

const statusLabels: Record<Member["status"], string> = {
  active: "활동",
  new: "새가족",
  care: "돌봄 필요",
  inactive: "비활성화",
};
