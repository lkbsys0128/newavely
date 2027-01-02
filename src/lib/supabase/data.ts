import { type Role } from "@/lib/rbac";
import { defaultAuditFilters, type AuditPage } from "@/lib/audit-search";
import { AccountAccessError, classifyDataLoadError, dataLoadMessageKey } from "@/lib/data-load-errors";
import { translate } from "@/lib/i18n";
import { getRenderMemberRow, readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import type {
  AdminFeedbackMessage,
  AttendanceExtraCount,
  AttendanceEvent,
  AuditLog,
  CalendarEvent,
  CareFollowup,
  CustomFieldDefinition,
  DeletedAuthUser,
  Group,
  ImportantLink,
  Member,
  MemberLinkRequest,
  MemberStatusMessage,
  NewFamilyApplicant,
} from "@/lib/types";
import type { createClient } from "@/lib/supabase/server";
import { formatMemberDisplayName } from "@/lib/member-names";
import { measureServerWork } from "@/lib/server-performance";

type SupabaseClient = Awaited<ReturnType<typeof createClient>>;

type DbGroup = {
  id: string;
  name: string;
  leader_member_id: string | null;
  leader?: { name: string | null } | Array<{ name: string | null }> | null;
};

type DbPublicDashboardGroup = {
  id: string;
  name: string;
  leader_member_id: string | null;
  leader_name: string | null;
};

type DbPublicDashboardMember = {
  id: string;
  name: string;
  group_id: string | null;
  group_name: string | null;
  status: "active" | "new" | "care" | "inactive";
  custom_fields: Record<string, unknown> | null;
  is_merged_placeholder: boolean;
  attendance_records?: Array<{
    event_id: string;
    status: "present" | "absent" | "excused";
  }> | null;
};

type DbPublicPermissionRoleCount = {
  role: Role;
  member_count: number;
};

type DbNewFamilyApplicant = {
  id: string;
  source_row_number: number;
  submitted_at: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  group_interest: string | null;
  expected_group: string | null;
  memo: string | null;
  status: NewFamilyApplicant["status"];
  source_data: Record<string, unknown> | null;
  converted_member_id: string | null;
  converted_at: string | null;
  converted_member?: { group_id: string | null; status: Member["status"]; role: Role } | null;
  last_synced_at: string;
  created_at: string;
  updated_at: string;
};

type DbMember = {
  id: string;
  auth_user_id: string | null;
  name: string;
  email: string | null;
  phone: string | null;
  address: string | null;
  baptism_status: string | null;
  role: Role;
  status: "active" | "new" | "care" | "inactive";
  custom_fields: Record<string, unknown> | null;
  care_notes: string | null;
  group_id: string | null;
  groups?: { name: string | null } | Array<{ name: string | null }> | null;
  attendance_records?:
    | Array<{
        event_id: string;
        status: "present" | "absent" | "excused";
        note: string | null;
        excuse_start_date: string | null;
        excuse_end_date: string | null;
        attendance_events?: { event_date: string; title: string } | Array<{ event_date: string; title: string }> | null;
      }>
    | null;
  care_followups?:
    | Array<{
        id: string;
        status: CareFollowup["status"];
        note: string;
        assigned_to_member_id: string | null;
        created_at: string;
        completed_at: string | null;
        assigned_to?: { name: string | null } | Array<{ name: string | null }> | null;
      }>
    | null;
};

type DbAttendanceEvent = {
  id: string;
  event_date: string;
  title: string;
};

type DbCalendarEvent = {
  id: string;
  event_date: string;
  title: string;
  description: string | null;
  event_type: CalendarEvent["eventType"] | null;
  created_at: string;
  updated_at: string;
  creator?: { name: string | null } | Array<{ name: string | null }> | null;
};

type DbCustomFieldDefinition = {
  id: string;
  key: string;
  label: string;
  field_type: "text" | "number" | "date" | "boolean";
  is_sensitive: boolean;
};

type DbAuditLog = {
  id: string;
  action: string;
  target_table: string;
  target_id: string | null;
  before_data: Record<string, unknown> | null;
  after_data: Record<string, unknown> | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  actor?: { name: string | null } | Array<{ name: string | null }> | null;
};

type DbAuditMemberSummary = {
  id: string;
  name: string | null;
  groups?: { name: string | null } | Array<{ name: string | null }> | null;
};

type DbImportantLink = {
  id: string;
  title: string;
  description: string | null;
  url: string;
  icon_key: ImportantLink["iconKey"] | null;
  created_at: string;
  creator?: { name: string | null } | Array<{ name: string | null }> | null;
};

type DbCommunityNote = {
  member_id: string;
  member_name: string;
  group_name: string | null;
  message: string;
  updated_at: string;
};

type DbAdminFeedbackMessage = {
  id: string;
  reporter_member_id: string;
  category: AdminFeedbackMessage["category"];
  title: string;
  message: string;
  status: AdminFeedbackMessage["status"];
  admin_note: string | null;
  created_at: string;
  updated_at: string;
  resolved_at: string | null;
  reporter?:
    | {
        name: string | null;
        custom_fields: Record<string, unknown> | null;
        groups?: { name: string | null } | Array<{ name: string | null }> | null;
      }
    | Array<{
        name: string | null;
        custom_fields: Record<string, unknown> | null;
        groups?: { name: string | null } | Array<{ name: string | null }> | null;
      }>
    | null;
};

type DbMemberLinkRequest = {
  id: string;
  requester_member_id: string;
  target_member_id: string | null;
  status: "pending" | "approved" | "rejected";
  note: string | null;
  created_at: string;
  resolved_at: string | null;
  requester?:
    | { name: string | null; email: string | null; status: DbMember["status"] | null }
    | Array<{ name: string | null; email: string | null; status: DbMember["status"] | null }>
    | null;
  target?: { name: string | null; email: string | null } | Array<{ name: string | null; email: string | null }> | null;
};

type DbDeletedAuthUser = {
  auth_user_id: string;
  deleted_member_id?: string | null;
  deleted_member_name: string | null;
  deleted_member_email?: string | null;
  created_at?: string;
  restore_requested_at?: string | null;
  restore_request_note?: string | null;
};

async function getDeletedAuthUserBlock(supabase: SupabaseClient, authUserId: string) {
  const { data, error } = await supabase
    .from("deleted_auth_users")
    .select("auth_user_id, deleted_member_name")
    .eq("auth_user_id", authUserId)
    .maybeSingle();

  if (error) {
    if (error.code === "42P01") return null;
    throw error;
  }

  return data as DbDeletedAuthUser | null;
}

export async function getOrCreateCurrentMember(
  supabase: SupabaseClient,
  user: { id: string; email?: string; name?: string },
  options: { renderSnapshot?: boolean } = {},
) {
  const deletedAuthUser = await getDeletedAuthUserBlock(supabase, user.id);
  if (deletedAuthUser) {
    throw new AccountAccessError("account_deleted",
      `이 Google 계정은 이전에 삭제된 멤버 계정과 연결되어 있어 지금은 로그인할 수 없습니다. 다시 활성화가 필요하면 Newavely 운영 관리자에게 연락해주세요.`,
    );
  }

  const readMember = options.renderSnapshot ? getRenderMemberRow : readCurrentMemberRow;
  const { data: existing, error: existingError } = await readMember(supabase, user.id);

  if (existingError) throw existingError;
  if (existing) {
    if (existing.status === "inactive") {
      throw new AccountAccessError("account_inactive", "이 계정은 현재 비활성화되어 로그인할 수 없습니다. 다시 활성화가 필요하면 Newavely 운영 관리자에게 연락해주세요.");
    }

    return {
      id: existing.id as string,
      groupId: (existing.group_id as string | null) ?? null,
      role: existing.role as Role,
      status: existing.status as DbMember["status"],
      needsOnboarding: existing.status === "new",
    };
  }

  // An auth account is not a roster member until it requests registration.
  return {
    id: "",
    groupId: null,
    role: "member" as Role,
    status: "new" as DbMember["status"],
    needsOnboarding: true,
  };
}

const DEFAULT_ATTENDANCE_TITLES = ["주일 예배", "순모임"] as const;

function getLosAngelesDateParts(date = new Date()) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    day: "2-digit",
    month: "2-digit",
    timeZone: "America/Los_Angeles",
    weekday: "short",
    year: "numeric",
  });
  const parts = Object.fromEntries(formatter.formatToParts(date).map((part) => [part.type, part.value]));
  return {
    day: parts.day,
    month: parts.month,
    weekday: parts.weekday,
    year: parts.year,
  };
}

export function getLosAngelesMostRecentSunday(date = new Date()) {
  const parts = getLosAngelesDateParts(date);
  const weekdayIndex = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(parts.weekday);
  const losAngelesDateAtNoonUtc = new Date(
    Date.UTC(Number(parts.year), Number(parts.month) - 1, Number(parts.day), 12),
  );
  losAngelesDateAtNoonUtc.setUTCDate(losAngelesDateAtNoonUtc.getUTCDate() - Math.max(weekdayIndex, 0));
  return losAngelesDateAtNoonUtc.toISOString().slice(0, 10);
}

export async function ensureAttendanceEvent(
  supabase: SupabaseClient,
  options: { autoCreateSundayWorship?: boolean; createdByMemberId?: string; targetDate?: string } = {},
) {
  return createAttendanceEvents(supabase,
    options.autoCreateSundayWorship ? options.targetDate || getLosAngelesMostRecentSunday() : "2026-05-24",
    [...DEFAULT_ATTENDANCE_TITLES], !options.autoCreateSundayWorship);
}

export async function createAttendanceEvents(
  supabase: SupabaseClient, eventDate: string, titles: string[], onlyIfEmpty = false,
) {
  const { data, error } = await supabase.rpc("ensure_attendance_events", {
    p_event_date: eventDate, p_titles: titles, p_only_if_empty: onlyIfEmpty,
  });
  if (error) throw error;
  return (data ?? []) as string[];
}

export function formatSupabaseError(error: unknown) {
  return translate("ko", dataLoadMessageKey(classifyDataLoadError(error)));
}

export async function getViewerDisplayName(supabase: SupabaseClient, memberId: string) {
  const { data, error } = await supabase.from("members").select("name,english_name:custom_fields->english_name")
    .eq("id", memberId).maybeSingle();
  if (error) throw error;
  return data ? formatMemberDisplayName({name: data.name, customFields: {english_name: data.english_name}}) : undefined;
}

export async function getGroupChoices(supabase: SupabaseClient, activeOnly = false): Promise<Pick<Group, "id" | "name">[]> {
  const query = supabase.from("groups").select("id, name");
  const { data, error } = await (activeOnly ? query.is("archived_year", null) : query).order("name");
  if (error) throw error;
  return data ?? [];
}

async function readDashboardEvents(supabase: SupabaseClient, ensureSunday = false) {
  const read = () => measureServerWork("query.attendance-events", () => supabase
    .from("attendance_events")
    .select("id, event_date, title")
    .order("event_date", { ascending: false })
    .order("title", { ascending: true }));
  const sunday = ensureSunday ? getLosAngelesMostRecentSunday() : null;
  const result = await read();
  if (!sunday || result.error) return result;
  // Reuse the list the page needs anyway. Only the locked RPC may fill a missing event.
  const complete = DEFAULT_ATTENDANCE_TITLES.every(title =>
    result.data?.some(event => event.event_date === sunday && event.title === title));
  if (complete) return result;
  await ensureAttendanceEvent(supabase, { autoCreateSundayWorship: true, targetDate: sunday });
  // Even a no-op can mean the cron or another leader created the pair after our read.
  return read();
}

export async function getDashboardData(supabase: SupabaseClient, selectedEventId?: string, options: {
  compactOverview?: boolean;
  ensureSunday?: boolean;
  attendanceHistory?: boolean;
  careFollowups?: boolean;
  attendanceEvents?: boolean;
  historyMemberId?: string;
} = {}) {
  const memberFields = options.compactOverview
    ? "id, name, email, role, status, custom_fields, group_id, groups!members_group_id_fkey(name)"
    : "id, auth_user_id, name, email, phone, address, baptism_status, role, status, custom_fields, care_notes, group_id, groups!members_group_id_fkey(name)";
  const attendanceFields = options.compactOverview
    ? ", attendance_records!attendance_records_member_id_fkey(event_id, status)"
    : ", attendance_records!attendance_records_member_id_fkey(event_id, status, note, excuse_start_date, excuse_end_date, attendance_events(event_date, title))";
  const careFields = ", care_followups!care_followups_member_id_fkey(id, status, note, assigned_to_member_id, created_at, completed_at, assigned_to:members!care_followups_assigned_to_member_id_fkey(name))";
  let membersQuery = supabase.from("members").select(memberFields
    + (options.attendanceHistory === false ? "" : attendanceFields)
    + (options.compactOverview || options.careFollowups === false ? "" : careFields)).order("name");
  // Filter only the embedded relation. Members with zero visits still count in the denominator.
  if (options.compactOverview && options.attendanceHistory !== false) {
    membersQuery = membersQuery.eq("attendance_records.status", "present");
  }
  if (options.historyMemberId) {
    if (options.attendanceHistory !== false) membersQuery = membersQuery.eq("attendance_records.member_id", options.historyMemberId);
    if (options.careFollowups !== false) membersQuery = membersQuery.eq("care_followups.member_id", options.historyMemberId);
  }
  const [
    { data: eventsData, error: eventsError },
    { data: groupsData, error: groupsError },
    { data: membersData, error: membersError },
  ] = await Promise.all([
    options.attendanceEvents === false ? Promise.resolve({ data: [], error: null }) : readDashboardEvents(supabase, options.ensureSunday),
    measureServerWork("query.groups", () => supabase
      .from("groups")
      .select("id, name, leader_member_id, leader:members!groups_leader_member_id_fkey(name)")
      .order("name")),
    measureServerWork("query.members", () => membersQuery),
  ]);

  if (eventsError) throw eventsError;
  if (groupsError) throw groupsError;
  if (membersError) throw membersError;

  const attendanceEvents = (eventsData as unknown as DbAttendanceEvent[]).map<AttendanceEvent>((event) => ({
    id: event.id,
    eventDate: event.event_date,
    title: event.title,
  }));

  const selectedEvent = attendanceEvents.find((event) => event.id === selectedEventId) ?? attendanceEvents[0];

  const groups = (groupsData as unknown as DbGroup[]).map<Group>((group) => {
    const leader = Array.isArray(group.leader) ? group.leader[0] : group.leader;
    return {
      id: group.id,
      name: group.name,
      leaderMemberId: group.leader_member_id,
      leaderName: leader?.name ?? "미배정",
    };
  });

  const members = (membersData as unknown as DbMember[]).map<Member>((member) => {
    const group = Array.isArray(member.groups) ? member.groups[0] : member.groups;
    const records = member.attendance_records ?? [];
    const attendanceHistory = options.compactOverview
      ? records.map(record => ({ eventId: record.event_id, status: record.status, eventDate: "", title: "", note: "", excuseStartDate: "", excuseEndDate: "" }))
      : records
      .map((record) => {
        const event = Array.isArray(record.attendance_events) ? record.attendance_events[0] : record.attendance_events;
        return {
          eventId: record.event_id,
          eventDate: event?.event_date ?? "",
          title: event?.title ?? "출석 이벤트",
          status: record.status,
          note: record.note ?? "",
          excuseStartDate: record.excuse_start_date ?? "",
          excuseEndDate: record.excuse_end_date ?? "",
        };
      })
      .sort((a, b) => b.eventDate.localeCompare(a.eventDate));
    const careFollowups = (member.care_followups ?? [])
      .map<CareFollowup>((followup) => {
        const assignedTo = Array.isArray(followup.assigned_to) ? followup.assigned_to[0] : followup.assigned_to;
        return {
          id: followup.id,
          status: followup.status,
          note: followup.note,
          assignedToMemberId: followup.assigned_to_member_id,
          assignedToName: assignedTo?.name ?? "미배정",
          createdAt: followup.created_at,
          completedAt: followup.completed_at,
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    const customFields = member.custom_fields ?? {};
    const mappedMember = {
      id: member.id,
      authUserId: member.auth_user_id ?? null,
      name: member.name,
      displayName: member.name,
      phone: member.phone ?? "미입력",
      groupId: member.group_id,
      groupName: group?.name ?? "미배정",
      role: member.role,
      status: member.status,
      email: member.email ?? "",
      address: member.address ?? "미입력",
      baptismStatus: member.baptism_status ?? "미입력",
      notes: member.care_notes ?? "메모 없음",
      customFields,
      present: Boolean(member.attendance_records?.some((record) => record.event_id === selectedEvent?.id && record.status === "present")),
      attendanceHistory,
      careFollowups,
    };
    return {
      ...mappedMember,
      displayName: formatMemberDisplayName(mappedMember),
    };
  });

  return {
    attendanceEventId: selectedEvent?.id,
    attendanceDate: selectedEvent?.eventDate ?? "2026-05-24",
    attendanceTitle: selectedEvent?.title ?? "주일 예배",
    attendanceEvents,
    groups,
    members,
  };
}

export async function getAttendanceExtraCounts(supabase: SupabaseClient): Promise<AttendanceExtraCount[]> {
  const { data, error } = await supabase
    .from("attendance_extra_counts")
    .select("event_date, clergy_count, team_leader_count, visitor_count, new_family_count, note, updated_by_member_id, updated_at")
    .order("event_date", { ascending: false });

  if (error) throw error;

  return (data ?? []).map((row) => ({
    eventDate: String(row.event_date),
    clergyCount: Number(row.clergy_count ?? 0),
    teamLeaderCount: Number(row.team_leader_count ?? 0),
    visitorCount: Number(row.visitor_count ?? 0),
    newFamilyCount: Number(row.new_family_count ?? 0),
    note: String(row.note ?? ""),
    updatedByMemberId: row.updated_by_member_id ? String(row.updated_by_member_id) : null,
    updatedAt: String(row.updated_at ?? ""),
  }));
}

export async function getPublicDashboardData(supabase: SupabaseClient, selectedEventId?: string, existingEvents?: Promise<AttendanceEvent[]>, includeRoleCounts = true) {
  const [
    { data: eventsData, error: eventsError },
    { data: groupsData, error: groupsError },
    { data: membersData, error: membersError },
    { data: roleCountsData, error: roleCountsError },
  ] = await Promise.all([
    existingEvents ? existingEvents.then((events) => ({ data: events.map((event) => ({ id: event.id, event_date: event.eventDate, title: event.title })), error: null })) : measureServerWork("query.attendance-events", () => supabase
      .from("attendance_events")
      .select("id, event_date, title")
      .order("event_date", { ascending: false })
      .order("title", { ascending: true })),
    measureServerWork("query.common-groups", () => supabase.rpc("get_public_dashboard_groups")),
    measureServerWork("query.common-members", () => supabase.rpc("get_public_dashboard_members")),
    includeRoleCounts ? measureServerWork("query.role-counts", () => supabase.rpc("get_public_permission_role_counts")) : Promise.resolve({ data: [], error: null }),
  ]);

  if (eventsError) throw eventsError;
  if (groupsError) throw groupsError;
  if (membersError) throw membersError;
  if (roleCountsError) throw roleCountsError;

  const attendanceEvents = (eventsData as unknown as DbAttendanceEvent[]).map<AttendanceEvent>((event) => ({
    id: event.id,
    eventDate: event.event_date,
    title: event.title,
  }));
  const selectedEvent = attendanceEvents.find((event) => event.id === selectedEventId) ?? attendanceEvents[0];

  const groups = ((groupsData ?? []) as unknown as DbPublicDashboardGroup[]).map<Group>((group) => ({
    id: group.id,
    name: group.name,
    leaderMemberId: group.leader_member_id,
    leaderName: group.leader_name ?? "미배정",
  }));

  const members = ((membersData ?? []) as unknown as DbPublicDashboardMember[]).map<Member>((member) => {
    const attendanceHistory = (member.attendance_records ?? []).map((record) => ({
      eventId: record.event_id,
      eventDate: "",
      title: "",
      status: record.status,
      note: "",
      excuseStartDate: "",
      excuseEndDate: "",
    }));
    const mappedMember = {
      id: member.id,
      authUserId: null,
      name: member.name,
      displayName: member.name,
      phone: "",
      groupId: member.group_id,
      groupName: member.group_name ?? "미배정",
      role: "member" as Role,
      status: member.status,
      email: member.is_merged_placeholder ? `${member.id}@merged.local` : "",
      address: "",
      baptismStatus: "",
      notes: "",
      customFields: member.custom_fields ?? {},
      present: Boolean(member.attendance_records?.some((record) => record.event_id === selectedEvent?.id && record.status === "present")),
      attendanceHistory,
      careFollowups: [],
    };
    return {
      ...mappedMember,
      displayName: formatMemberDisplayName(mappedMember),
    };
  });

  return {
    attendanceEventId: selectedEvent?.id,
    attendanceDate: selectedEvent?.eventDate ?? "2026-05-24",
    attendanceTitle: selectedEvent?.title ?? "주일 예배",
    attendanceEvents,
    groups,
    members,
    permissionRoleCounts: ((roleCountsData ?? []) as unknown as DbPublicPermissionRoleCount[]).map((row) => ({
      role: row.role,
      count: Number(row.member_count ?? 0),
    })),
  };
}

export async function getCustomFieldDefinitions(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("member_custom_field_definitions")
    .select("id, key, label, field_type, is_sensitive")
    .order("label");

  if (error) throw error;

  return (data as unknown as DbCustomFieldDefinition[]).map<CustomFieldDefinition>((field) => ({
    id: field.id,
    key: field.key,
    label: field.label,
    fieldType: field.field_type,
    isSensitive: field.is_sensitive,
  }));
}

export async function getAuditLogs(supabase: SupabaseClient, filters = defaultAuditFilters, page = 1): Promise<AuditPage> {
  const { data, error } = await supabase.rpc("search_audit_logs_by_person", {
    p_scope: filters.scope,
    p_name: filters.name.trim(), p_category: filters.category, p_period: filters.period,
    p_start: filters.period === "custom" ? filters.start : null,
    p_end: filters.period === "custom" ? filters.end : null, p_page: page,
  });

  if (error) throw error;

  const logs = data.items as DbAuditLog[];
  const eventIds = new Set<string>();
  const memberIds = new Set<string>();

  for (const log of logs) {
    for (const eventId of getAuditLogEventIds(log)) {
      eventIds.add(eventId);
    }
    for (const memberId of getAuditLogMemberIds(log)) {
      memberIds.add(memberId);
    }
  }

  const eventSummaryById = new Map<string, string>();
  if (eventIds.size > 0) {
    const { data: events, error: eventsError } = await supabase
      .from("attendance_events")
      .select("id, event_date, title")
      .in("id", Array.from(eventIds));

    if (eventsError) throw eventsError;

    for (const event of (events ?? []) as DbAttendanceEvent[]) {
      eventSummaryById.set(event.id, `${event.event_date} · ${event.title}`);
    }
  }

  const memberSummaryById = new Map<string, AuditLog["memberSummaries"][number]>();
  if (memberIds.size > 0) {
    const { data: members, error: membersError } = await supabase
      .from("members")
      .select("id, name, groups!members_group_id_fkey(name)")
      .in("id", Array.from(memberIds));

    if (membersError) throw membersError;

    for (const member of (members ?? []) as DbAuditMemberSummary[]) {
      const group = Array.isArray(member.groups) ? member.groups[0] : member.groups;
      memberSummaryById.set(member.id, member.name
        ? { id: member.id, name: member.name, group: group?.name ?? "미배정" }
        : `이름 없음 · ${group?.name ?? "미배정"}`);
    }
  }

  const items = logs.map<AuditLog>((log) => {
    const actor = Array.isArray(log.actor) ? log.actor[0] : log.actor;
    const requester = log.action === "member.restore_deleted_auth_user.request" ? log.after_data?.name : undefined;
    const logEventIds = getAuditLogEventIds(log);
    const logMemberIds = getAuditLogMemberIds(log);
    return {
      id: log.id,
      action: log.action,
      targetTable: log.target_table,
      targetId: log.target_id,
      actorName: actor?.name ?? (typeof requester === "string" ? requester : ""),
      beforeData: log.before_data,
      afterData: log.after_data,
      metadata: log.metadata ?? {},
      eventSummaries: logEventIds.map((eventId) => eventSummaryById.get(eventId) ?? eventId),
      memberSummaries: logMemberIds.map((memberId) => memberSummaryById.get(memberId) ?? memberId),
      createdAt: log.created_at,
    };
  });
  return { items, total: data.total, page: data.page };
}

function getAuditLogEventIds(log: DbAuditLog) {
  const ids = new Set<string>();
  const collect = (value: unknown) => {
    if (typeof value === "string" && value.trim()) ids.add(value);
  };

  collect(log.metadata?.eventId);
  if (Array.isArray(log.metadata?.eventIds)) {
    for (const eventId of log.metadata.eventIds) collect(eventId);
  }
  collect(log.before_data?.event_id);
  collect(log.after_data?.event_id);
  if (log.target_table === "attendance_events") collect(log.target_id);

  return Array.from(ids);
}

function getAuditLogMemberIds(log: DbAuditLog) {
  const ids = new Set<string>();
  const collect = (value: unknown) => {
    if (typeof value === "string" && /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value)) ids.add(value);
  };

  collect(log.metadata?.memberId);
  collect(log.metadata?.member);
  collect(log.metadata?.targetMemberId);
  collect(log.before_data?.target_member_id);
  collect(log.after_data?.target_member_id);
  if (Array.isArray(log.metadata?.memberIds)) {
    for (const memberId of log.metadata.memberIds) collect(memberId);
  }
  collect(log.before_data?.member_id);
  collect(log.after_data?.member_id);
  if (log.target_table === "members") collect(log.target_id);

  return Array.from(ids);
}

export async function getImportantLinks(supabase: SupabaseClient): Promise<ImportantLink[]> {
  const { data, error } = await supabase
    .from("important_links")
    .select("id, title, description, url, icon_key, created_at, creator:members!important_links_created_by_member_id_fkey(name)")
    .order("display_order", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }

  return ((data ?? []) as unknown as DbImportantLink[]).map((link) => {
    const creator = Array.isArray(link.creator) ? link.creator[0] : link.creator;
    return {
      id: link.id,
      title: link.title,
      description: link.description ?? "",
      url: link.url,
      iconKey: link.icon_key ?? "default",
      createdByName: creator?.name ?? "알 수 없음",
      createdAt: link.created_at,
    };
  });
}

export async function getCalendarEvents(supabase: SupabaseClient): Promise<CalendarEvent[]> {
  const { data, error } = await supabase
    .from("calendar_events")
    .select("id, event_date, title, description, event_type, created_at, updated_at, creator:members!calendar_events_created_by_member_id_fkey(name)")
    .order("event_date", { ascending: true })
    .order("created_at", { ascending: true });

  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }

  return ((data ?? []) as unknown as DbCalendarEvent[]).map((event) => {
    const creator = Array.isArray(event.creator) ? event.creator[0] : event.creator;
    return {
      id: event.id,
      eventDate: event.event_date,
      title: event.title,
      description: event.description ?? "",
      eventType: event.event_type ?? "event",
      createdByName: creator?.name ?? "알 수 없음",
      createdAt: event.created_at,
      updatedAt: event.updated_at,
    };
  });
}

export async function getHomeCalendarEvents(supabase: SupabaseClient, from: string, through: string) {
  const { data, error } = await supabase
    .from("calendar_events")
    .select("id, event_date, title, description")
    .gte("event_date", from)
    .lte("event_date", through)
    .order("event_date")
    .order("created_at")
    .limit(32);
  if (error) throw error;
  return (data ?? []).map(row => ({
    id: row.id as string,
    eventDate: row.event_date as string,
    title: row.title as string,
    description: (row.description ?? "") as string,
  }));
}

export async function getMemberStatusMessages(supabase: SupabaseClient): Promise<MemberStatusMessage[]> {
  const { data, error } = await supabase.rpc("get_community_notes");
  if (error) {
    if (["42P01", "42883", "PGRST202"].includes(error.code)) return [];
    throw error;
  }
  return ((data ?? []) as DbCommunityNote[]).map((row) => ({
    memberId: row.member_id,
    memberName: row.member_name,
    groupName: row.group_name ?? "",
    message: row.message,
    updatedAt: row.updated_at,
  }));
}

export async function getMyMemberStatusMessage(supabase: SupabaseClient, memberId: string): Promise<MemberStatusMessage[]> {
  const { data, error } = await supabase
    .from("member_status_messages")
    .select("message, updated_at")
    .eq("member_id", memberId)
    .maybeSingle();

  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }
  return data ? [{ memberId, memberName: "", groupName: "", message: data.message, updatedAt: data.updated_at }] : [];
}

export async function getFeedbackAlerts(
  supabase: SupabaseClient,
): Promise<Pick<AdminFeedbackMessage, "id" | "title" | "status" | "reporterName">[]> {
  // Match the inbox window before filtering active messages in the notification bar.
  const { data, error } = await supabase.from("admin_feedback_messages")
    .select("id,title,status,reporter:members!admin_feedback_messages_reporter_member_id_fkey(name,english_name:custom_fields->english_name)")
    .order("created_at", { ascending: false })
    .limit(100);
  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }
  return (data ?? []).map(({ id, title, status, reporter }) => {
    const member = Array.isArray(reporter) ? reporter[0] : reporter;
    return {
      id, title, status,
      reporterName: formatMemberDisplayName({
        name: member?.name ?? "알 수 없음",
        customFields: { english_name: member?.english_name },
      }),
    };
  });
}

export async function getAdminFeedbackMessages(
  supabase: SupabaseClient,
  currentMemberId: string,
  includeAll: boolean,
  window?: {filter?: "active" | "finished" | "all"; page: number},
): Promise<AdminFeedbackMessage[]> {
  let query = supabase
    .from("admin_feedback_messages")
    .select(
      "id, reporter_member_id, category, title, message, status, admin_note, created_at, updated_at, resolved_at, reporter:members!admin_feedback_messages_reporter_member_id_fkey(name, custom_fields, groups!members_group_id_fkey(name))",
    )
    .order("created_at", { ascending: false })
    .order("id", { ascending: false });

  if (!includeAll) {
    query = query.eq("reporter_member_id", currentMemberId);
  }
  if (window) {
    const filter = window.filter ?? (includeAll ? "active" : "all");
    if (filter === "active") query = query.in("status", ["open", "reviewing"]);
    if (filter === "finished") query = query.in("status", ["resolved", "closed"]);
    const offset = window.page * 50;
    query = query.range(offset, offset + 50); // 50 rows and one next-page sentinel
  } else {
    query = query.limit(100);
  }

  const { data, error } = await query;

  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }

  return ((data ?? []) as unknown as DbAdminFeedbackMessage[]).map((item) => {
    const reporter = Array.isArray(item.reporter) ? item.reporter[0] : item.reporter;
    const group = Array.isArray(reporter?.groups) ? reporter?.groups[0] : reporter?.groups;

    return {
      id: item.id,
      reporterMemberId: item.reporter_member_id,
      reporterName: formatMemberDisplayName({
        name: reporter?.name ?? "알 수 없음",
        customFields: reporter?.custom_fields ?? {},
      }),
      reporterGroupName: group?.name ?? "미배정",
      category: item.category,
      title: item.title,
      message: item.message,
      status: item.status,
      adminNote: item.admin_note ?? "",
      createdAt: item.created_at,
      updatedAt: item.updated_at,
      resolvedAt: item.resolved_at,
    };
  });
}

export async function getNewFamilyApplicants(supabase: SupabaseClient, includeMemberAssignment = false): Promise<NewFamilyApplicant[]> {
  const columns = "id, source_row_number, submitted_at, name, email, phone, group_interest, expected_group, memo, status, source_data, converted_member_id, converted_at, last_synced_at, created_at, updated_at";
  const { data, error } = await supabase
    .from("new_family_applicants")
    .select(includeMemberAssignment
      ? `${columns}, converted_member:members!new_family_applicants_converted_member_id_fkey(group_id,status,role)`
      : columns)
    .order("submitted_at", { ascending: false, nullsFirst: false })
    .order("source_row_number", { ascending: false })
    .limit(300);

  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }

  return ((data ?? []) as unknown as DbNewFamilyApplicant[]).map((applicant) => ({
    id: applicant.id,
    sourceRowNumber: applicant.source_row_number,
    submittedAt: applicant.submitted_at,
    name: applicant.name,
    email: applicant.email ?? "",
    phone: applicant.phone ?? "",
    groupInterest: applicant.group_interest ?? "",
    expectedGroup: applicant.expected_group ?? "",
    memo: applicant.memo ?? "",
    status: applicant.status,
    sourceData: applicant.source_data ?? {},
    convertedMemberId: applicant.converted_member_id,
    convertedAt: applicant.converted_at,
    ...(includeMemberAssignment ? { registeredMember: applicant.converted_member ? {
      groupId: applicant.converted_member.group_id,
      status: applicant.converted_member.status,
      role: applicant.converted_member.role,
    } : null } : {}),
    lastSyncedAt: applicant.last_synced_at,
    createdAt: applicant.created_at,
    updatedAt: applicant.updated_at,
  }));
}

export async function getDeletedAuthUsers(supabase: SupabaseClient): Promise<DeletedAuthUser[]> {
  const { data, error } = await supabase
    .from("deleted_auth_users")
    .select("auth_user_id, deleted_member_id, deleted_member_name, deleted_member_email, created_at, restore_requested_at, restore_request_note")
    .not("restore_requested_at", "is", null)
    .order("created_at", { ascending: false });

  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }

  const deletedUsers = data as unknown as DbDeletedAuthUser[];
  const deletedMemberIds = deletedUsers.map((user) => user.deleted_member_id).filter((id): id is string => Boolean(id));
  const auditBeforeDataByTargetId = new Map<string, Record<string, unknown>>();

  if (deletedMemberIds.length > 0) {
    const { data: auditData, error: auditError } = await supabase
      .from("audit_logs")
      .select("target_id, before_data")
      .eq("action", "member.permanent_delete")
      .in("target_id", deletedMemberIds);

    if (auditError && auditError.code !== "42P01") throw auditError;

    for (const log of (auditData ?? []) as Array<{ target_id: string | null; before_data: Record<string, unknown> | null }>) {
      if (log.target_id && log.before_data) auditBeforeDataByTargetId.set(log.target_id, log.before_data);
    }
  }

  return deletedUsers.map((user) => ({
    authUserId: user.auth_user_id,
    deletedMemberId: user.deleted_member_id ?? null,
    deletedMemberName: user.deleted_member_name ?? "삭제된 멤버",
    deletedMemberEmail: user.deleted_member_email ?? "",
    deletedAt: user.created_at ?? "",
    restoreRequestedAt: user.restore_requested_at ?? null,
    restoreRequestNote: user.restore_request_note ?? "",
    restoreData: user.deleted_member_id ? auditBeforeDataByTargetId.get(user.deleted_member_id) ?? null : null,
  }));
}

export async function getMemberLinkRequests(supabase: SupabaseClient, currentMemberId: string, includeAll: boolean) {
  let query = supabase
    .from("member_link_requests")
    .select(
      "id, requester_member_id, target_member_id, status, note, created_at, resolved_at, requester:members!member_link_requests_requester_member_id_fkey(name, email, status), target:members!member_link_requests_target_member_id_fkey(name, email)",
    )
    .order("created_at", { ascending: false })
    .limit(100);

  if (!includeAll) {
    query = query.eq("requester_member_id", currentMemberId);
  }

  const { data, error } = await query;

  if (error) {
    if (error.code === "42P01") return [];
    throw error;
  }

  return (data as unknown as DbMemberLinkRequest[]).map<MemberLinkRequest>((request) => {
    const requester = Array.isArray(request.requester) ? request.requester[0] : request.requester;
    const target = Array.isArray(request.target) ? request.target[0] : request.target;
    return {
      id: request.id,
      requesterMemberId: request.requester_member_id,
      requesterName: requester?.name ?? "알 수 없음",
      requesterEmail: requester?.email ?? "",
      requesterStatus: requester?.status ?? null,
      targetMemberId: request.target_member_id,
      targetName: target?.name ?? "관리자 확인 필요",
      targetEmail: target?.email ?? "",
      status: request.status,
      note: request.note ?? "",
      createdAt: request.created_at,
      resolvedAt: request.resolved_at,
    };
  });
}
