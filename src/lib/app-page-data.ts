import { attendanceExpectationExceptions, expectsAttendance } from "@/lib/member-participation";
import { attachParticipation, getParticipationHistory } from "@/lib/supabase/member-participation";
import { renderAccess } from "@/lib/supabase/individual-access";
import type { IndividualKey } from "@/lib/permission-center";
import { hasPermission, roles, type Role } from "@/lib/rbac";
import { randomUUID } from "node:crypto";
import { classifyDataLoadError, type DataLoadErrorCode } from "@/lib/data-load-errors";
import { indexAttendance } from "@/lib/attendance-index";
import { measureServerWork } from "@/lib/server-performance";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { homeCalendarThrough, homeCommunityNotes } from "@/lib/community-home";
import type { CalendarSourceEvent } from "@/lib/community-calendar";
import type { DashboardBirthdayList } from "@/components/dashboard-birthdays";
import { buildDailyAttendanceTotals, buildDailyGroupAttendance, type DailyAttendanceTotal, type DailyGroupAttendancePoint } from "@/lib/attendance-trend";
import type {
  AdminFeedbackMessage,
  AttendanceExtraCount,
  AttendanceEvent,
  CalendarEvent,
  CustomFieldDefinition,
  DeletedAuthUser,
  Group,
  ImportantLink,
  Member,
  MemberLinkRequest,
  MemberStatusMessage,
  NewFamilyApplicant,
} from "@/lib/types";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { scopeMembersForRole } from "@/lib/member-visibility";
import { mergeProfileDirectory, type ProfileDirectoryRow } from "@/lib/member-profile-directory";
import { isAttendanceRosterMember, isStatsExcludedMember } from "@/lib/member-filters";
import { getAttendanceVisibleGroups } from "@/lib/group-filters";
import { calculateKoreanAge, getMemberMinistryValues, ministryOptions, normalizeJobValue } from "@/lib/member-field-options";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import {
  formatSupabaseError,
  getAuditLogs,
  getCalendarEvents,
  getHomeCalendarEvents,
  getAdminFeedbackMessages,
  getFeedbackAlerts,
  getAttendanceExtraCounts,
  getCustomFieldDefinitions,
  getDashboardData,
  getGroupChoices,
  getViewerDisplayName,
  getDeletedAuthUsers,
  getImportantLinks,
  getMemberLinkRequests,
  getMemberStatusMessages,
  getMyMemberStatusMessage,
  getNewFamilyApplicants,
  getOrCreateCurrentMember,
  getPublicDashboardData,
} from "@/lib/supabase/data";

export type AppUser = {
  individualAccess?: IndividualKey[];
  id: string;
  name: string;
  email: string;
  role: Role;
};

export type PageHeaderData = {
  status: "ready";
  currentMemberId: string;
  user: AppUser;
  memberLinkRequests: MemberLinkRequest[];
  adminFeedbackMessages: Awaited<ReturnType<typeof getFeedbackAlerts>>;
};

type SupportData = PageHeaderData & {
  feedbackInbox: AdminFeedbackMessage[];
  groups: Pick<Group, "id" | "name">[];
  auditLogs?: Awaited<ReturnType<typeof getAuditLogs>>;
  newFamilyApplicants: NewFamilyApplicant[];
};

export type ReadyAppPageData = PageHeaderData & {
  attendanceDate: string;
  attendanceTitle: string;
  attendanceEventId?: string;
  attendanceEvents: AttendanceEvent[];
  attendanceExtraCounts: AttendanceExtraCount[];
  calendarEvents: CalendarEvent[];
  members: Member[];
  groups: Group[];
  deletedAuthUsers: DeletedAuthUser[];
  importantLinks: ImportantLink[];
  memberStatusMessages: MemberStatusMessage[];
  customFieldDefinitions: CustomFieldDefinition[];
  dashboardMetrics: DashboardMetrics;
  globalStats: GlobalAppStats;
};

export type DashboardMetrics = {
  totalMembers: number;
  activeMembers: number;
  inactiveMembers: number;
  presentMembers: number;
  attendanceEligibleMembers: number;
  groups: number;
};

export type StatSummaryRow = {
  label: string;
  count: number;
  ratio: number;
};

export type StatisticsSummary = {
  totalMembers: number;
  gender: StatSummaryRow[];
  age: StatSummaryRow[];
  job: StatSummaryRow[];
  ministry: StatSummaryRow[];
};

export type InsightMember = {
  age?: number;
  id: string;
  name: string;
  meta?: string;
};

export type BirthdayInsightMember = InsightMember & {
  day: number;
};

export type InsightBucket = {
  unassigned?: boolean;
  label: string;
  members: InsightMember[];
};

export type BirthdayMonthBucket = {
  month: number;
  label: string;
  members: BirthdayInsightMember[];
};

export type DashboardInsights = {
  statisticsSummary: StatisticsSummary;
  upcomingBirthdays: BirthdayMonthBucket[];
  birthdayMonths: BirthdayMonthBucket[];
  groupRosters: InsightBucket[];
  ministryRosters: InsightBucket[];
  jobDistribution: InsightBucket[];
  ageDistribution: InsightBucket[];
};

export type GroupPageStats = {
  activeMembers: number;
  assignedMembers: number;
  unassignedMembers: number;
  assignedLeaderCount: number;
  groups: Array<{
    id: string;
    memberCount: number;
    careCount: number;
  }>;
};

export type GroupAttendanceSummary = {
  id: string;
  latestWorshipRate: number | null;
  averageWorshipRate: number | null;
  latestGroupMeetingRate: number | null;
  averageGroupMeetingRate: number | null;
};

export type AttendanceGroupStat = {
  id: string;
  name: string;
  presentCount: number;
  totalCount: number;
  actualPresentCount?: number;
  registeredCount?: number;
  rate: number;
};

export type AttendanceAggregateGroupStat = {
  eventType: string;
  id: string;
  name: string;
  memberCount: number;
  possibleCount: number;
  presentCount: number;
  excusedCount: number;
  rate: number;
};

export type AttendanceEventTrendStat = AttendanceEvent & {
  presentCount: number;
  rate: number;
};

export type AttendanceEventGroupTrendStat = {
  eventId: string;
  eventDate: string;
  eventType: string;
  groupId: string;
  groupName: string;
  totalCount: number;
  presentCount: number;
  excusedCount: number;
  rate: number;
};

export type AttendancePageStats = {
  dailyTotals: DailyAttendanceTotal[];
  dailyGroupTrend: DailyGroupAttendancePoint[];
  activeMemberCount: number;
  registeredRosterCount?: number;
  actualPresentCount?: number;
  currentPresentCount: number;
  currentExcusedCount: number;
  currentAbsentCount: number;
  currentAttendanceRate: number;
  groupAttendanceStats: AttendanceGroupStat[];
  unassigned: AttendanceGroupStat;
  eventTrend: AttendanceEventTrendStat[];
  aggregateGroupStats: AttendanceAggregateGroupStat[];
  eventGroupTrend: AttendanceEventGroupTrendStat[];
};

export type PermissionRoleCount = {
  role: Role;
  count: number;
};

export type PermissionPageStats = {
  roleCounts: PermissionRoleCount[];
  activeAdminCount: number;
  leaderAndStaffCount: number;
};

export type GlobalAppStats = {
  sundays?: ReturnType<typeof communitySundays>;
  dashboardMetrics: DashboardMetrics;
  statisticsSummary: StatisticsSummary;
  dashboardInsights: DashboardInsights;
  groupPage: GroupPageStats;
  groupAttendanceSummary: GroupAttendanceSummary[];
  attendance: AttendancePageStats;
  permissions: PermissionPageStats;
};

export type OnboardingAppPageData = {
  status: "onboarding";
  user: AppUser;
  currentMemberId: string;
  members: Member[];
  memberLinkRequests: MemberLinkRequest[];
};

export type AppPageData<T extends PageHeaderData = ReadyAppPageData> =
  | { status: "setup" }
  | { status: "auth" }
  | { status: "error"; message: string; errorCode?: DataLoadErrorCode; reference?: string }
  | OnboardingAppPageData
  | T;

type AppPageKind =
  | "dashboard"
  | "attendance"
  | "members"
  | "member-detail"
  | "profile"
  | "groups"
  | "permissions"
  | "audit"
  | "feedback"
  | "new-family"
  | "calendar"
  | "links";

type AppPageDataOptions = {
  attendanceEventId?: string;
  page?: AppPageKind;
  memberId?: string;
  feedbackWindow?: {filter?: "active" | "finished" | "all"; page: number};
};

export function buildDashboardMetrics(members: Member[], groups: Group[]): DashboardMetrics {
  const visibleMembers = members.filter((member) => !isStatsExcludedMember(member));
  const activeMembers = visibleMembers.filter((member) => member.status !== "inactive");
  const presentMembers = activeMembers.filter((member) => member.present);

  return {
    totalMembers: visibleMembers.length,
    activeMembers: activeMembers.length,
    inactiveMembers: visibleMembers.length - activeMembers.length,
    presentMembers: presentMembers.length,
    attendanceEligibleMembers: activeMembers.length,
    groups: groups.length,
  };
}

// Dates are Pacific calendar days. A missing event is distinct from zero recorded check-ins.
export function communitySundays(members: Member[], events: AttendanceEvent[], today: string) {
  const anchor = new Date(today + "T12:00:00Z");
  anchor.setUTCDate(anchor.getUTCDate() - anchor.getUTCDay());
  const weeks = Array.from({ length: 4 }, (_, index) => {
    const day = new Date(anchor);
    day.setUTCDate(day.getUTCDate() - 7 * index);
    return { date: day.toISOString().slice(0, 10), worship: null as number | null, meeting: null as number | null };
  });
  const slots = new Map<string, { index: number; key: "worship" | "meeting" }>();
  for (const event of events) {
    const index = weeks.findIndex(week => week.date === event.eventDate);
    if (index < 0 || (event.title !== "주일 예배" && event.title !== "순모임")) continue;
    const key = event.title === "주일 예배" ? "worship" : "meeting";
    weeks[index][key] = 0;
    slots.set(event.id, { index, key });
  }
  for (const member of members) {
    const seen = new Set<string>();
    for (const entry of member.attendanceHistory) {
      if (entry.status !== "present") continue;
      const slot = slots.get(entry.eventId);
      if (!slot) continue;
      const { index, key } = slot;
      const identity = index + key;
      if (seen.has(identity)) continue;
      seen.add(identity);
      weeks[index][key] = (weeks[index][key] ?? 0) + 1;
    }
  }
  return weeks;
}

export function buildGlobalAppStats(
  members: Member[],
  groups: Group[],
  attendanceEvents: AttendanceEvent[],
  selectedEventId?: string,
  permissionRoleCounts?: PermissionRoleCount[],
  attendanceExtraCounts: AttendanceExtraCount[] = [],
  page: AppPageKind | "all" = "all",
  operations = false,
): GlobalAppStats {
  const visibleMembers = members.filter((member) => !isStatsExcludedMember(member));
  const activeMembers = visibleMembers.filter((member) => member.status !== "inactive");
  const attendanceGroups = getAttendanceVisibleGroups(groups);
  const attendanceGroupIds = new Set(attendanceGroups.map((group) => group.id));
  const attendanceMembers = visibleMembers
    .filter(isAttendanceRosterMember)
    .filter((member) => !member.groupId || attendanceGroupIds.has(member.groupId));
  const roleCounts =
    permissionRoleCounts ??
    (["owner", "admin", "leader", "staff", "assistant", "welcome", "member"] as Role[]).map((role) => ({
      role,
      count: activeMembers.filter((member) => member.role === role).length,
    }));
  const dashboardMetrics = buildDashboardMetrics(members, groups);
  const selectedEvent = attendanceEvents.find((event) => event.id === selectedEventId) ?? attendanceEvents[0];
  const expectedMembers = attendanceMembers.filter(member => expectsAttendance(member, selectedEvent?.eventDate));
  const currentPresentCount = expectedMembers.filter((member) => isPresentForEvent(member, selectedEvent?.id)).length;
  const currentExcusedCount = expectedMembers.filter((member) => getAttendanceStatusForEvent(member, selectedEvent?.id) === "excused").length;
  const currentAbsentCount = Math.max(expectedMembers.length - currentPresentCount - currentExcusedCount, 0);
  const needsDashboard = page === "all" || page === "dashboard";
  const needsAttendance = page === "all" || page === "attendance";
  const needsGroups = needsDashboard || page === "groups";
  const statsMembers = needsAttendance ? attendanceMembers : [];
  const statsEvents = needsAttendance ? attendanceEvents : [];
  const statsGroups = needsAttendance ? attendanceGroups : [];
  const attendanceIndex = indexAttendance(statsMembers);

  const dashboardInsights = buildDashboardInsights(needsDashboard || page === "calendar" ? activeMembers : [], needsDashboard ? groups : [], !operations);
  return {
    ...(operations && { sundays: communitySundays(attendanceMembers, attendanceEvents, pacificCalendarToday()) }),
    dashboardMetrics,
    statisticsSummary: needsDashboard ? dashboardInsights.statisticsSummary : buildStatisticsSummary([]),
    dashboardInsights,
    groupPage: buildGroupPageStats(needsGroups ? activeMembers : [], needsGroups ? groups : []),
    groupAttendanceSummary: buildDashboardGroupAttendanceSummary(needsDashboard ? attendanceMembers : [], needsDashboard ? attendanceGroups : [], needsDashboard ? attendanceEvents : []),
    permissions: {
      roleCounts,
      activeAdminCount: roleCounts.find((row) => row.role === "admin")?.count ?? 0,
      leaderAndStaffCount:
        (roleCounts.find((row) => row.role === "leader")?.count ?? 0) + (roleCounts.find((row) => row.role === "staff")?.count ?? 0),
    },
    attendance: {
      dailyTotals: buildDailyAttendanceTotals(statsMembers, needsAttendance ? visibleMembers : [], statsEvents, attendanceExtraCounts),
      dailyGroupTrend: buildDailyGroupAttendance(statsMembers, statsEvents),
      activeMemberCount: expectedMembers.length,
      registeredRosterCount: attendanceMembers.length,
      actualPresentCount: attendanceMembers.filter(member => isPresentForEvent(member, selectedEvent?.id)).length,
      currentPresentCount,
      currentExcusedCount,
      currentAbsentCount,
      currentAttendanceRate: expectedMembers.length ? Math.round((currentPresentCount / expectedMembers.length) * 100) : 0,
      groupAttendanceStats: buildCurrentGroupAttendanceStats(statsMembers, statsGroups, selectedEvent?.id, selectedEvent?.eventDate),
      unassigned: buildCurrentAttendanceGroupStat(
        "unassigned",
        "미배정",
        statsMembers.filter((member) => !member.groupId),
        selectedEvent?.id,
        selectedEvent?.eventDate,
      ),
      eventTrend: buildEventTrendStats(statsMembers, statsEvents, selectedEvent?.id, currentPresentCount, attendanceIndex),
      aggregateGroupStats: buildAggregateAttendanceGroupStats(statsMembers, statsGroups, statsEvents),
      eventGroupTrend: buildEventGroupTrendStats(statsMembers, statsGroups, statsEvents, attendanceIndex),
    },
  };
}

async function getServiceRolePermissionCounts(): Promise<PermissionRoleCount[] | undefined> {
  try {
    const supabase = createServiceRoleClient();
    const { data, error } = await supabase.from("members").select("role, email, status, custom_fields").neq("status", "inactive");
    if (error) throw error;

    const counts = new Map<Role, number>(roles.map((role) => [role, 0]));
    for (const member of data ?? []) {
      const role = member.role as Role;
      if (!roles.includes(role)) continue;
      const customFields = member.custom_fields && typeof member.custom_fields === "object" ? member.custom_fields : {};
      if (typeof member.email === "string" && member.email.toLowerCase().endsWith("@merged.local")) continue;
      if (customFields.test_account === true) continue;
      if (customFields.ministry_account === true) continue;
      counts.set(role, (counts.get(role) ?? 0) + 1);
    }

    return roles.map((role) => ({ role, count: counts.get(role) ?? 0 }));
  } catch {
    return undefined;
  }
}

async function getServiceRoleAttendanceExtraCounts(): Promise<AttendanceExtraCount[] | undefined> {
  try {
    return await getAttendanceExtraCounts(createServiceRoleClient());
  } catch {
    return undefined;
  }
}


function isMissingPublicDashboardDataRpc(error: unknown) {
  if (!error || typeof error !== "object") return false;
  const maybeError = error as { code?: unknown; message?: unknown };
  const code = typeof maybeError.code === "string" ? maybeError.code : "";
  const message = typeof maybeError.message === "string" ? maybeError.message : "";
  return code === "PGRST202" || code === "42883" || message.includes("get_public_dashboard_");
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

function buildDashboardInsights(members: Member[], groups: Group[], includeBirthdays = true): DashboardInsights {
  const sortedMembers = [...members].sort((a, b) => a.name.localeCompare(b.name));
  const birthdayMonths = includeBirthdays ? buildBirthdayMonths(sortedMembers) : [];

  return {
    statisticsSummary: buildStatisticsSummary(sortedMembers),
    upcomingBirthdays: includeBirthdays ? buildUpcomingBirthdayMonths(birthdayMonths) : [],
    birthdayMonths,
    groupRosters: buildGroupRosters(sortedMembers, groups),
    ministryRosters: buildMinistryRosters(sortedMembers),
    jobDistribution: buildJobDistribution(sortedMembers),
    ageDistribution: buildAgeDistribution(sortedMembers),
  };
}

function buildUpcomingBirthdayMonths(birthdayMonths: BirthdayMonthBucket[], today = new Date()): BirthdayMonthBucket[] {
  const currentMonth = today.getMonth() + 1;
  const nextMonth = currentMonth === 12 ? 1 : currentMonth + 1;

  return [currentMonth, nextMonth].map((month, index) => ({
    ...birthdayMonths[month - 1],
    label: index === 0 ? "이번달" : "다음달",
  }));
}

function buildBirthdayMonths(members: Member[]): BirthdayMonthBucket[] {
  const months: BirthdayMonthBucket[] = Array.from({ length: 12 }, (_, i) => ({
    month: i + 1, label: `${i + 1}월`, members: [],
  }));
  for (const member of members) {
    const [, month, day] = getCustomFieldString(member, "birthdate").split("-").map(Number);
    if (!months[month - 1] || !day) continue;
    months[month - 1].members.push({
      id: member.id, name: member.displayName, day,
      meta: `${day}일${member.groupName ? ` · ${member.groupName}` : ""}`,
    });
  }
  for (const bucket of months) bucket.members.sort((a, b) => a.day - b.day || a.name.localeCompare(b.name));
  return months;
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

function buildGroupPageStats(members: Member[], groups: Group[]): GroupPageStats {
  const assignedMembers = members.filter((member) => member.groupId);
  return {
    activeMembers: members.length,
    assignedMembers: assignedMembers.length,
    unassignedMembers: members.length - assignedMembers.length,
    assignedLeaderCount: groups.filter((group) => group.leaderMemberId).length,
    groups: groups.map((group) => {
      const groupMembers = members.filter((member) => member.groupId === group.id);
      return {
        id: group.id,
        memberCount: groupMembers.length,
        careCount: groupMembers.filter(
          (member) => member.status === "care" || member.careFollowups.some((followup) => followup.status !== "resolved"),
        ).length,
      };
    }),
  };
}

function buildDashboardGroupAttendanceSummary(members: Member[], groups: Group[], attendanceEvents: AttendanceEvent[]): GroupAttendanceSummary[] {
  const worshipEvents = attendanceEvents.filter((event) => event.title === "주일 예배");
  const groupMeetingEvents = attendanceEvents.filter((event) => event.title === "순모임");

  return groups.map((group) => {
    const groupMembers = members.filter((member) => member.groupId === group.id);
    const worship = buildGroupAttendanceRates(groupMembers, worshipEvents);
    const groupMeeting = buildGroupAttendanceRates(groupMembers, groupMeetingEvents);
    return {
      id: group.id,
      latestWorshipRate: worship.latestRate,
      averageWorshipRate: worship.averageRate,
      latestGroupMeetingRate: groupMeeting.latestRate,
      averageGroupMeetingRate: groupMeeting.averageRate,
    };
  });
}

function buildGroupAttendanceRates(members: Member[], events: AttendanceEvent[]) {
  const latestEvent = events[0];
  const latestRate = latestEvent ? calculateEventAttendanceRate(members.filter(member => expectsAttendance(member, latestEvent.eventDate)), latestEvent.id) : null;
  const possibleCount = events.reduce((sum, event) => sum + members.filter(member => expectsAttendance(member, event.eventDate)).length, 0);
  if (!possibleCount) return { latestRate, averageRate: null };
  const eventDates = new Map(events.map(event => [event.id, event.eventDate]));
  let presentCount = 0;
  for (const member of members) {
    for (const record of member.attendanceHistory) {
      if (eventDates.has(record.eventId) && expectsAttendance(member, eventDates.get(record.eventId)) && record.status === "present") presentCount += 1;
    }
  }
  return { latestRate, averageRate: Math.round((presentCount / possibleCount) * 100) };
}

function buildCurrentGroupAttendanceStats(members: Member[], groups: Group[], eventId?: string, date?: string): AttendanceGroupStat[] {
  return groups.map((group) =>
    buildCurrentAttendanceGroupStat(
      group.id,
      group.name,
      members.filter((member) => member.groupId === group.id),
      eventId,
      date,
    ),
  );
}

function buildCurrentAttendanceGroupStat(id: string, name: string, members: Member[], eventId?: string, date?: string): AttendanceGroupStat {
  const expected = members.filter(member => expectsAttendance(member, date));
  const presentCount = expected.filter((member) => isPresentForEvent(member, eventId)).length;
  return {
    id,
    name,
    presentCount,
    totalCount: expected.length,
    actualPresentCount: members.filter(member => isPresentForEvent(member, eventId)).length,
    registeredCount: members.length,
    rate: expected.length ? Math.round((presentCount / expected.length) * 100) : 0,
  };
}

function buildEventTrendStats(
  members: Member[],
  attendanceEvents: AttendanceEvent[],
  selectedEventId: string | undefined,
  currentPresentCount: number,
  index = indexAttendance(members),
): AttendanceEventTrendStat[] {
  return attendanceEvents.map((event) => {
    const expected = members.filter(member => expectsAttendance(member, event.eventDate));
    const presentCount =
      event.id === selectedEventId
        ? currentPresentCount
        : expected.filter((member) => index.get(member.id)?.get(event.id)?.status === "present").length;
    return {
      ...event,
      presentCount,
      rate: expected.length ? Math.round((presentCount / expected.length) * 100) : 0,
    };
  });
}

function buildAggregateAttendanceGroupStats(members: Member[], groups: Group[], attendanceEvents: AttendanceEvent[]) {
  const eventTypes = ["all", ...new Set(attendanceEvents.map((event) => event.title))];
  return eventTypes.flatMap((eventType) => {
    const filteredEvents = eventType === "all" ? attendanceEvents : attendanceEvents.filter((event) => event.title === eventType);
    const eventDates = new Map(filteredEvents.map(event => [event.id, event.eventDate]));
    return [
      ...groups.map((group) =>
        buildAggregateAttendanceStat(
          eventType,
          group.id,
          group.name,
          members.filter((member) => member.groupId === group.id),
          eventDates,
        ),
      ),
      buildAggregateAttendanceStat(
        eventType,
        "unassigned",
        "미배정",
        members.filter((member) => !member.groupId),
        eventDates,
      ),
    ];
  });
}

function buildEventGroupTrendStats(members: Member[], groups: Group[], attendanceEvents: AttendanceEvent[], index = indexAttendance(members)): AttendanceEventGroupTrendStat[] {
  const groupEntries = [
    ...groups.map((group) => ({
      id: group.id,
      name: group.name,
      members: members.filter((member) => member.groupId === group.id),
    })),
    {
      id: "unassigned",
      name: "미배정",
      members: members.filter((member) => !member.groupId),
    },
  ];

  return attendanceEvents.flatMap((event) =>
    groupEntries
      .filter((group) => group.members.length > 0)
      .map((group) => {
        const expected = group.members.filter(member => expectsAttendance(member, event.eventDate));
        const presentCount = expected.filter((member) => index.get(member.id)?.get(event.id)?.status === "present").length;
        const excusedCount = expected.filter((member) => index.get(member.id)?.get(event.id)?.status === "excused").length;
        return {
          eventId: event.id,
          eventDate: event.eventDate,
          eventType: event.title,
          groupId: group.id,
          groupName: group.name,
          totalCount: expected.length,
          presentCount,
          excusedCount,
          rate: expected.length ? Math.round((presentCount / expected.length) * 100) : 0,
        };
      }),
  );
}

function buildAggregateAttendanceStat(
  eventType: string,
  id: string,
  name: string,
  members: Member[],
  eventDates: Map<string, string>,
): AttendanceAggregateGroupStat {
  const possibleCount = [...eventDates.values()].reduce((sum, date) => sum + members.filter(member => expectsAttendance(member, date)).length, 0);
  let presentCount = 0;
  let excusedCount = 0;
  for (const member of members) {
    for (const record of member.attendanceHistory) {
      if (!eventDates.has(record.eventId) || !expectsAttendance(member, eventDates.get(record.eventId))) continue;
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

function isPresentForEvent(member: Member, eventId?: string) {
  return Boolean(eventId && member.attendanceHistory.some((record) => record.eventId === eventId && record.status === "present"));
}

function getAttendanceStatusForEvent(member: Member, eventId?: string) {
  const record = member.attendanceHistory.find((item) => item.eventId === eventId);
  return record?.status ?? "absent";
}

function calculateEventAttendanceRate(members: Member[], eventId: string) {
  if (!members.length) return null;
  const presentCount = members.filter((member) => isPresentForEvent(member, eventId)).length;
  return Math.round((presentCount / members.length) * 100);
}

function buildMinistrySummaryRows(members: Member[]): StatSummaryRow[] {
  const uniqueAssignedMemberIds = new Set<string>();
  const assignments = members.map(member => ({ id: member.id, ministries: getMemberMinistries(member) }));
  const teamRows = ministryOptions.map((ministry) => {
    const assignedMembers = assignments.filter(member => member.ministries.includes(ministry));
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

type SupportPage = "audit" | "feedback" | "new-family";
type DashboardOptions = Omit<AppPageDataOptions, "page"> & { page?: Exclude<AppPageKind, SupportPage> };
export function getAppPageData(options: Omit<AppPageDataOptions, "page"> & {page: SupportPage}): Promise<AppPageData<SupportData>>;
export function getAppPageData(options?: DashboardOptions): Promise<AppPageData>;
export async function getAppPageData(options: AppPageDataOptions = {}): Promise<AppPageData<ReadyAppPageData | SupportData>> {
  return measureServerWork(`page.${options.page ?? "dashboard"}`, () => loadAppPageData(options));
}

type MemberHome = {
  status: "member-home";
  today: string;
  memberStatusMessages: MemberStatusMessage[] | null;
  calendarEvents: CalendarSourceEvent[] | null;
  birthdays: DashboardBirthdayList | null;
};
type OperationsPageData = AppPageData | { status: "restricted" };

function chooseAttendanceShortcutEvent(events: AttendanceEvent[]) {
  if (!events.length) return undefined;
  const today = pacificCalendarToday();
  const date = events.some(event => event.eventDate === today) ? today : events[0].eventDate;
  const candidates = events.filter(event => event.eventDate === date);
  return candidates.find(event => event.title === "순모임") ?? candidates.find(event => event.title === "주일 예배") ?? candidates[0];
}

// Only this projection crosses the operations RSC boundary. Never serialize the underlying roster or history.
export function buildOperationsOverview({
  currentMemberId, user, members, groups, attendanceEvents, globalStats,
}: Pick<ReadyAppPageData, "currentMemberId" | "user" | "members" | "groups" | "attendanceEvents" | "globalStats">) {
  const viewer = members.find(member => member.id === currentMemberId);
  const ownGroup = viewer && hasPermission(user.role, "attendance:write")
    ? groups.find(group => group.leaderMemberId === viewer.id) ?? groups.find(group => group.id === viewer.groupId)
    : undefined;
  const allGroups = ["owner", "admin", "leader"].includes(user.role);
  const myGroup = (user.role === "staff" || user.role === "assistant") && ownGroup;
  const care = allGroups || myGroup ? members.filter(member =>
    !member.attendanceHistoryHidden && member.status === "care" && !isStatsExcludedMember(member)
    && (allGroups || (myGroup && member.groupId === myGroup.id))
  ).length : null;
  const { statisticsSummary, groupRosters, ministryRosters, jobDistribution, ageDistribution } = globalStats.dashboardInsights;
  const counts = new Map(globalStats.groupPage.groups.map(group => [group.id, group.memberCount]));
  const rates = new Map(globalStats.groupAttendanceSummary.map(group => [group.id, group]));
  const summaries = groups.map(group => {
    const shared = rates.get(group.id);
    // Only use the scoped fallback for groups outside the attendance roster.
    // A shared null rate is authoritative: no expected appearances, not missing data.
    const scoped = !shared
      ? members.filter(member => member.groupName === group.name && member.status !== "inactive" && !member.attendanceHistoryHidden && !isStatsExcludedMember(member))
      : [];
    const worship = !shared ? buildGroupAttendanceRates(scoped, attendanceEvents.filter(event => event.title === "주일 예배")) : undefined;
    const meeting = !shared ? buildGroupAttendanceRates(scoped, attendanceEvents.filter(event => event.title === "순모임")) : undefined;
    return {
      id: group.id, name: group.name, leaderName: group.leaderName, hasLeader: Boolean(group.leaderMemberId), memberCount: counts.get(group.id) ?? 0,
      latestWorshipRate: shared ? shared.latestWorshipRate : worship?.latestRate ?? null,
      averageWorshipRate: shared ? shared.averageWorshipRate : worship?.averageRate ?? null,
      latestGroupMeetingRate: shared ? shared.latestGroupMeetingRate : meeting?.latestRate ?? null,
      averageGroupMeetingRate: shared ? shared.averageGroupMeetingRate : meeting?.averageRate ?? null,
    };
  });
  return {
    user: { name: user.name, role: user.role },
    ownGroup: ownGroup && { id: ownGroup.id, name: ownGroup.name },
    attendanceShortcutEvent: ownGroup ? chooseAttendanceShortcutEvent(attendanceEvents) : undefined,
    metrics: globalStats.dashboardMetrics,
    dashboardInsights: { statisticsSummary, groupRosters, ministryRosters, jobDistribution, ageDistribution },
    sundays: globalStats.sundays ?? [],
    participation: attendanceEvents[0] ? { date: attendanceEvents[0].eventDate, title: attendanceEvents[0].title, expected: globalStats.attendance.activeMemberCount, actual: globalStats.attendance.actualPresentCount ?? 0, registered: globalStats.attendance.registeredRosterCount ?? 0, rate: globalStats.attendance.activeMemberCount ? globalStats.attendance.currentAttendanceRate : null } : null,
    unassigned: globalStats.groupPage.unassignedMembers,
    care,
    careGroup: myGroup ? myGroup.name : null,
    summaries,
  };
}

export type OperationsOverview = ReturnType<typeof buildOperationsOverview>;

export function getHomePageData() {
  return measureServerWork("page.home", () => loadAppPageData({ page: "dashboard" }, "home"));
}

export function getOperationsPageData() {
  return measureServerWork("page.operations-overview", () => loadAppPageData({ page: "dashboard" }, "operations"));
}

async function readHomeSection<T>(read: () => Promise<T>): Promise<T | null> {
  try { return await read(); }
  catch { return null; }
}

function loadAppPageData(options: AppPageDataOptions): Promise<AppPageData<ReadyAppPageData | SupportData>>;
function loadAppPageData(options: { page: "dashboard" }, mode: "home"): Promise<Exclude<AppPageData, { status: "ready" }> | MemberHome>;
function loadAppPageData(options: { page: "dashboard" }, mode: "operations"): Promise<OperationsPageData>;
async function loadAppPageData(options: AppPageDataOptions, mode?: "home" | "operations"): Promise<AppPageData<ReadyAppPageData | SupportData> | MemberHome | { status: "restricted" }> {
  const page = options.page ?? "dashboard";
  if (!hasSupabaseEnv()) {
    return { status: "setup" };
  }

  const { supabase, user } = await getRequestAuth();

  if (!user) {
    return { status: "auth" };
  }

  try {
    const currentMember = await measureServerWork("auth.member", () => getOrCreateCurrentMember(supabase, {
      id: user.id,
      email: user.email,
      name: user.user_metadata?.full_name,
    }, { renderSnapshot: true }));

    if (currentMember.needsOnboarding) {
      const memberLinkRequests = currentMember.id ? await getMemberLinkRequests(supabase, currentMember.id, false) : [];
      return {
        status: "onboarding",
        user: { id: user.id, name: user.user_metadata?.full_name ?? user.email ?? "새 로그인 사용자", email: user.email ?? "", role: currentMember.role },
        currentMemberId: currentMember.id,
        members: [],
        memberLinkRequests,
      };
    }
    if (mode === "home") {
      const today = pacificCalendarToday();
      const [memberStatusMessages, calendarEvents, birthdays] = await Promise.all([
        readHomeSection(async () => homeCommunityNotes(await getMemberStatusMessages(supabase), today)),
        readHomeSection(() => getHomeCalendarEvents(supabase, today, homeCalendarThrough(today))),
        readHomeSection(async () => {
          const { data, error } = await measureServerWork("query.dashboard-birthdays", () => supabase.rpc("get_dashboard_birthdays"));
          if (error) throw error;
          return data as DashboardBirthdayList | null;
        }),
      ]);
      return { status: "member-home", today, memberStatusMessages, calendarEvents, birthdays };
    }
    if (mode === "operations" && currentMember.role === "member") return { status: "restricted" };
    const canManageRoles = hasPermission(currentMember.role, "roles:manage");
    // These routes never render roster statistics. Keep the same onboarding and notification gates.
    if (page === "feedback" || page === "new-family" || page === "audit") {
      const individualAccess = page === "new-family" ? await renderAccess() : [];
      const canReadNewFamily = hasPermission(currentMember.role, "new-family:read") || individualAccess.includes("newFamily");
      const showApplicants = page === "new-family" && canReadNewFamily;
      const canAssignRegisteredNewFamily = (hasPermission(currentMember.role, "new-family:write") || individualAccess.includes("newFamily")) &&
        hasPermission(currentMember.role, "members:write") && currentMember.role !== "staff";
      const [name, groups, newFamilyApplicants, auditLogs, feedbackInbox, alerts, memberLinkRequests] = await Promise.all([
        page !== "audit" ? getViewerDisplayName(supabase, currentMember.id) : undefined,
        showApplicants ? getGroupChoices(supabase, true) : [],
        showApplicants ? getNewFamilyApplicants(supabase, canAssignRegisteredNewFamily) : [],
        page === "audit" && canManageRoles ? getAuditLogs(supabase) : undefined,
        page === "feedback" ? getAdminFeedbackMessages(supabase, currentMember.id, canManageRoles, options.feedbackWindow) : [],
        canManageRoles && page !== "feedback" ? getFeedbackAlerts(supabase) : [],
        canManageRoles ? getMemberLinkRequests(supabase, currentMember.id, true) : [],
      ]);
      return {
        status: "ready", currentMemberId: currentMember.id,
        user: { id: user.id, name: name ?? user.user_metadata?.full_name ?? user.email ?? "새 로그인 사용자",
          email: user.email ?? "", role: currentMember.role, individualAccess },
        groups, newFamilyApplicants, auditLogs, feedbackInbox, memberLinkRequests,
        adminFeedbackMessages: page === "feedback" ? feedbackInbox : alerts,
      };
    }
    const ensureSunday = page === "attendance" && hasPermission(currentMember.role, "attendance:write") && currentMember.role !== "assistant";
    const needsPublicDashboard = page === "attendance" ||
      (["dashboard", "groups", "calendar", "permissions"].includes(page) && !hasPermission(currentMember.role, "members:write"));
    const needsHistory = ["dashboard", "attendance", "members", "groups", "member-detail"].includes(page);
    const dashboardPromise = getDashboardData(supabase, options.attendanceEventId, {
      compactOverview: mode === "operations",
      ensureSunday,
      attendanceHistory: needsHistory,
      attendanceEvents: needsHistory || page === "calendar",
      careFollowups: mode !== "operations" && ["dashboard", "members", "groups", "member-detail"].includes(page),
      historyMemberId: page === "member-detail" ? options.memberId : undefined,
    });
    const [dashboardData, sharedDashboardData] = await Promise.all([
      dashboardPromise,
      needsPublicDashboard && !currentMember.needsOnboarding
        ? getPublicDashboardData(supabase, options.attendanceEventId, dashboardPromise.then((data) => data.attendanceEvents), page === "permissions").catch((error) => {
            if (!isMissingPublicDashboardDataRpc(error)) throw error;
            return null;
          })
        : Promise.resolve(null),
    ]);
    const currentRosterMember = dashboardData.members.find((member) => member.id === currentMember.id);
    const individualAccess = page === "attendance" ? await renderAccess() : [];
    const fullCheck = page === "attendance" && individualAccess.includes("attendanceCheck");
    // Delegated check-in requires the shared roster, never a fallback to private member rows.
    if (fullCheck && !sharedDashboardData) throw new Error("Attendance roster unavailable");
    const manageEvents = page === "attendance" && individualAccess.includes("attendanceManage");
    const appUser = {
      individualAccess,
      id: user.id,
      name: currentRosterMember?.displayName ?? user.user_metadata?.full_name ?? user.email ?? "새 로그인 사용자",
      email: user.email ?? "",
      role: currentMember.role,
    };

    const publicDashboardData = sharedDashboardData ?? dashboardData;
    const needsParticipation = ["dashboard", "attendance", "members", "groups", "member-detail", "profile"].includes(page);
    const scopedParticipation = needsParticipation ? await getParticipationHistory(supabase, page === "member-detail" ? options.memberId : page === "profile" ? currentMember.id : undefined) : null;
    if (scopedParticipation) dashboardData.members = attachParticipation(dashboardData.members, scopedParticipation);
    // The common dashboard RPC deliberately does not return private participation history.
    // Use the server-only credential for aggregate calculations, not the client roster.
    let statisticsMembers = publicDashboardData.members;
    if (scopedParticipation && ["dashboard", "attendance"].includes(page)) {
      const allParticipation = ["owner", "admin", "leader"].includes(currentMember.role)
        ? scopedParticipation : await getParticipationHistory(createServiceRoleClient());
      if (!allParticipation) throw new Error("Participation statistics unavailable");
      statisticsMembers = attachParticipation(statisticsMembers, allParticipation);
    }
    const shouldLoadCustomFields = page === "profile" || page === "member-detail";
    const shouldLoadDeletedAuthUsers = page === "permissions";
    const shouldLoadImportantLinks = page === "links";
    const shouldLoadLinkRequests = canManageRoles || page === "profile" || page === "permissions";
    const shouldLoadCalendarEvents = page === "calendar";
    const shouldLoadAttendanceExtraCounts = page === "attendance" && (hasPermission(currentMember.role, "attendance:read") || manageEvents);
    const [
      allCustomFieldDefinitions,
      deletedAuthUsers,
      importantLinks,
      memberStatusMessages,
      adminFeedbackMessages,
      memberLinkRequests,
      calendarEvents,
      attendanceExtraCounts,
    ] = await Promise.all([
      shouldLoadCustomFields && hasPermission(currentMember.role, "members:read")
        ? getCustomFieldDefinitions(supabase)
        : Promise.resolve([]),
      shouldLoadDeletedAuthUsers && canManageRoles ? getDeletedAuthUsers(supabase) : Promise.resolve([]),
      shouldLoadImportantLinks && hasPermission(currentMember.role, "links:read") ? getImportantLinks(supabase) : Promise.resolve([]),
      mode !== "operations" && page === "dashboard" ? getMemberStatusMessages(supabase)
        : page === "profile" ? getMyMemberStatusMessage(supabase, currentMember.id) : Promise.resolve([]),
      canManageRoles ? getFeedbackAlerts(supabase) : Promise.resolve([]),
      shouldLoadLinkRequests ? getMemberLinkRequests(supabase, currentMember.id, canManageRoles) : Promise.resolve([]),
      shouldLoadCalendarEvents ? getCalendarEvents(supabase) : Promise.resolve([]),
      shouldLoadAttendanceExtraCounts
        ? getServiceRoleAttendanceExtraCounts().then((counts) => counts ?? getAttendanceExtraCounts(supabase).catch(() => []))
        : Promise.resolve([]),
    ]);
    const customFieldDefinitions = hasPermission(currentMember.role, "sensitive:read")
      ? allCustomFieldDefinitions
      : allCustomFieldDefinitions.filter((field) => !field.isSensitive);
    const isWelcomeAttendancePage = currentMember.role === "welcome" && page === "attendance";
    let scopedMembers = isWelcomeAttendancePage || fullCheck
      ? publicDashboardData.members
      : scopeMembersForRole({
          role: currentMember.role,
          currentMemberId: currentMember.id,
          groups: dashboardData.groups,
          members: dashboardData.members,
        });
    if (fullCheck && dashboardData.attendanceEventId) {
      // Delegated check-in already exposes historical attendance, including its rates and follow-up.
      // Send only exceptions on displayed historical event dates and the explicitly selected date,
      // never private participation revisions or unselected future plans.
      if (scopedParticipation) {
        const dates = [...new Set(dashboardData.attendanceEvents.map(event => event.eventDate))];
        const today = pacificCalendarToday();
        const exceptions = new Map(statisticsMembers.map(member => [member.id,
          attendanceExpectationExceptions(member, dates, today, dashboardData.attendanceDate)]));
        scopedMembers = scopedMembers.map(member => ({
          ...member, participationHistory: undefined,
          participationNotExpectedDates: exceptions.get(member.id) ?? [],
        }));
      }
      // Use the shared roster, not private member rows. Only load notes for the displayed date.
      const { data: notes, error } = await supabase.rpc("delegated_attendance_notes", {
        p_event_id: dashboardData.attendanceEventId,
      });
      if (error) throw error;
      type Note = {member_id:string; event_id:string; note:string; excuse_start_date:string; excuse_end_date:string};
      const byRecord = new Map(((notes ?? []) as Note[]).map(row => [row.member_id + row.event_id,row]));
      scopedMembers = scopedMembers.map(member => ({
        ...member,
        attendanceHistory:member.attendanceHistory.map(record => {
          const row = byRecord.get(member.id + record.eventId);
          return row ? {...record,note:row.note ?? "",excuseStartDate:row.excuse_start_date ?? "",excuseEndDate:row.excuse_end_date ?? ""} : record;
        }),
      }));
    }
    if (["members", "groups"].includes(page) && !["owner", "admin", "leader"].includes(currentMember.role)) {
      const { data: directory, error } = await supabase.rpc("get_member_profile_directory");
      if (error) throw error;
      scopedMembers = mergeProfileDirectory(scopedMembers, (directory ?? []) as ProfileDirectoryRow[]);
    }
    // Masked directory entries have no custom fields. Keep the actor and all
    // permission targets intact, but don't reintroduce non-person rows in lists.
    if (["groups", "attendance", "members", "dashboard"].includes(page) && !canManageRoles) {
      const excluded = new Set(statisticsMembers.filter(isStatsExcludedMember).map(member => member.id));
      scopedMembers = scopedMembers.filter(member => !member.attendanceHistoryHidden || !excluded.has(member.id));
    }
    const publicPermissionRoleCounts =
      "permissionRoleCounts" in publicDashboardData ? (publicDashboardData.permissionRoleCounts as PermissionRoleCount[]) : undefined;
    const permissionRoleCounts = page === "permissions"
      ? (await getServiceRolePermissionCounts()) ?? publicPermissionRoleCounts
      : undefined;
    const globalStats = buildGlobalAppStats(
      statisticsMembers,
      publicDashboardData.groups,
      publicDashboardData.attendanceEvents,
      publicDashboardData.attendanceEventId,
      permissionRoleCounts,
      attendanceExtraCounts,
      page,
      mode === "operations",
    );

    return {
      status: "ready",
      currentMemberId: currentMember.id,
      user: appUser,
      attendanceDate: dashboardData.attendanceDate,
      attendanceTitle: dashboardData.attendanceTitle,
      attendanceEventId: dashboardData.attendanceEventId,
      attendanceEvents: dashboardData.attendanceEvents,
      attendanceExtraCounts,
      calendarEvents,
      members: scopedMembers,
      groups: publicDashboardData.groups,
      memberLinkRequests,
      deletedAuthUsers,
      importantLinks,
      memberStatusMessages,
      adminFeedbackMessages,
      customFieldDefinitions,
      dashboardMetrics: globalStats.dashboardMetrics,
      globalStats,
    };
  } catch (error) {
    const errorCode = classifyDataLoadError(error);
    const reference = randomUUID();
    console.error("app_page_load_failed", { reference, code: errorCode });
    return { status: "error", message: formatSupabaseError(error), errorCode, reference };
  }
}
