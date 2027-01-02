import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const dataSource = readFileSync(new URL("../src/lib/supabase/data.ts", import.meta.url), "utf8");
const schemaSource = readFileSync(new URL("../db/schema.sql", import.meta.url), "utf8");
const staleLinkCleanupSource = readFileSync(new URL("../db/009_cleanup_stale_member_link_requests.sql", import.meta.url), "utf8");
const memberDeletePolicySource = readFileSync(new URL("../db/010_admin_member_delete_policy.sql", import.meta.url), "utf8");
const memberLinkAdminPolicySource = readFileSync(new URL("../db/011_member_link_request_admin_policy.sql", import.meta.url), "utf8");
const ownerRoleMigrationSource = readFileSync(new URL("../db/012_owner_role.sql", import.meta.url), "utf8");
const ownerRolePoliciesSource = readFileSync(new URL("../db/013_owner_role_policies.sql", import.meta.url), "utf8");
const deleteRolePoliciesSource = readFileSync(new URL("../db/014_delete_role_policies.sql", import.meta.url), "utf8");
const attendanceObservabilitySource = readFileSync(
  new URL("../db/015_attendance_observability.sql", import.meta.url),
  "utf8",
);
const attendanceImportNotesCleanupSource = readFileSync(
  new URL("../db/016_clear_attendance_import_notes.sql", import.meta.url),
  "utf8",
);
const memberEnglishNamesSource = readFileSync(new URL("../db/017_member_english_names.sql", import.meta.url), "utf8");
const deletedAuthUserBlocksSource = readFileSync(new URL("../db/018_deleted_auth_user_blocks.sql", import.meta.url), "utf8");
const deletedAuthRestoreRequestsSource = readFileSync(new URL("../db/019_deleted_auth_restore_requests.sql", import.meta.url), "utf8");
const importantLinksSource = readFileSync(new URL("../db/021_important_links.sql", import.meta.url), "utf8");
const memberStatusMessagesSource = readFileSync(new URL("../db/022_member_status_messages.sql", import.meta.url), "utf8");
const staffLeaderParitySource = readFileSync(new URL("../db/023_staff_leader_parity.sql", import.meta.url), "utf8");
const adminFeedbackMessagesSource = readFileSync(new URL("../db/024_admin_feedback_messages.sql", import.meta.url), "utf8");
const publicDashboardDataSource = readFileSync(new URL("../db/026_public_dashboard_data.sql", import.meta.url), "utf8");
const newFamilyApplicantsSource = readFileSync(new URL("../db/027_new_family_applicants.sql", import.meta.url), "utf8");
const newFamilyStatusFlowSource = readFileSync(new URL("../db/028_new_family_status_flow.sql", import.meta.url), "utf8");
const newFamilyExpectedGroupSource = readFileSync(new URL("../db/029_new_family_expected_group.sql", import.meta.url), "utf8");
const welcomeTeamRoleSource = readFileSync(new URL("../db/030_welcome_team_role.sql", import.meta.url), "utf8");
const welcomeTeamNewFamilyPoliciesSource = readFileSync(
  new URL("../db/031_welcome_team_new_family_policies.sql", import.meta.url),
  "utf8",
);
const publicPermissionRoleCountsSource = readFileSync(new URL("../db/032_public_permission_role_counts.sql", import.meta.url), "utf8");
const testAccountStatsExclusionSource = readFileSync(
  new URL("../db/033_test_account_stats_exclusion.sql", import.meta.url),
  "utf8",
);
const attendanceExtraCountsSource = readFileSync(new URL("../db/034_attendance_extra_counts.sql", import.meta.url), "utf8");
const communityLeaderAttendanceRolesSource = readFileSync(
  new URL("../db/035_community_leader_attendance_roles.sql", import.meta.url),
  "utf8",
);
const publicDashboardCommunityLeaderRoleSource = readFileSync(
  new URL("../db/036_public_dashboard_community_leader_role.sql", import.meta.url),
  "utf8",
);
const assistantRoleSource = readFileSync(new URL("../db/037_assistant_role.sql", import.meta.url), "utf8");
const calendarEventsSource = readFileSync(new URL("../db/038_calendar_events.sql", import.meta.url), "utf8");
const attendanceExtraNotesSource = readFileSync(new URL("../db/039_attendance_extra_notes.sql", import.meta.url), "utf8");
const actionsSource = readFileSync(new URL("../src/app/actions.ts", import.meta.url), "utf8");
const appPageDataSource = readFileSync(new URL("../src/lib/app-page-data.ts", import.meta.url), "utf8");
const rbacSource = readFileSync(new URL("../src/lib/rbac.ts", import.meta.url), "utf8");
const globalCssSource = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
const appGateSource = readFileSync(new URL("../src/components/app-page-gate.tsx", import.meta.url), "utf8");
const errorPanelSource = readFileSync(new URL("../src/components/error-panel.tsx", import.meta.url), "utf8");
const dashboardSource = readFileSync(new URL("../src/components/dashboard.tsx", import.meta.url), "utf8");
const attendanceFollowupUi = readFileSync(new URL("../src/components/attendance-followup.tsx", import.meta.url), "utf8");
const attendanceFollowupSource = readFileSync(new URL("../src/lib/attendance-followup.ts", import.meta.url), "utf8");
const attendanceExtraUi = readFileSync(new URL("../src/components/attendance-extra-counts.tsx", import.meta.url), "utf8");
const memberVisibilitySource = readFileSync(new URL("../src/lib/member-visibility.ts", import.meta.url), "utf8");
const feedbackPageSource = readFileSync(new URL("../src/app/feedback/page.tsx", import.meta.url), "utf8");
const feedbackWorkspaceSource = readFileSync(new URL("../src/components/feedback-workspace.tsx", import.meta.url), "utf8");
const googleSheetsSource = readFileSync(new URL("../src/lib/google-sheets.ts", import.meta.url), "utf8");
const layoutSource = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const memberDetailSource = readFileSync(new URL("../src/components/member-detail.tsx", import.meta.url), "utf8");
const memberStatusComposerSource = readFileSync(
  new URL("../src/components/member-status-composer.tsx", import.meta.url),
  "utf8",
);
const onboardingSource = readFileSync(new URL("../src/components/onboarding-panel.tsx", import.meta.url), "utf8");
const profilePageSource = readFileSync(new URL("../src/app/profile/page.tsx", import.meta.url), "utf8");
const sectionNavSource = readFileSync(new URL("../src/components/section-nav.tsx", import.meta.url), "utf8");
const homePageSource = readFileSync(new URL("../src/app/page.tsx", import.meta.url), "utf8");
const operationsPageSource = readFileSync(new URL("../src/app/operations/overview/page.tsx", import.meta.url), "utf8");
const newFamilyPageSource = readFileSync(new URL("../src/app/new-family/page.tsx", import.meta.url), "utf8");
const calendarPageSource = readFileSync(new URL("../src/app/calendar/page.tsx", import.meta.url), "utf8");
const newFamilySyncSource = readFileSync(new URL("../src/lib/new-family-sync.ts", import.meta.url), "utf8");
const newFamilyCronSource = readFileSync(new URL("../src/app/api/cron/sync-new-family/route.ts", import.meta.url), "utf8");
const vercelConfigSource = readFileSync(new URL("../vercel.json", import.meta.url), "utf8");
const mobileAwareNavSource = readFileSync(new URL("../src/components/mobile-aware-nav.tsx", import.meta.url), "utf8");
const navigationSource = readFileSync(new URL("../src/lib/navigation.ts", import.meta.url), "utf8");
const uiEmojisSource = readFileSync(new URL("../src/lib/ui-emojis.ts", import.meta.url), "utf8");
const cronAttendanceRouteSource = readFileSync(
  new URL("../src/app/api/cron/ensure-sunday-attendance/route.ts", import.meta.url),
  "utf8",
);
const supabaseEnvSource = readFileSync(new URL("../src/lib/supabase/env.ts", import.meta.url), "utf8");

test("dashboard member query disambiguates group and attendance embeds", () => {
  assert.match(dataSource, /id, auth_user_id, name/);
  assert.match(dataSource, /groups!members_group_id_fkey\(name\)/);
  assert.match(
    dataSource,
    /attendance_records!attendance_records_member_id_fkey\(event_id, status, note, excuse_start_date, excuse_end_date, attendance_events\(event_date, title\)\)/,
  );
  assert.match(dataSource, /care_followups!care_followups_member_id_fkey\(/);
  assert.match(dataSource, /assigned_to:members!care_followups_assigned_to_member_id_fkey\(name\)/);
});

test("dashboard queries do not use known ambiguous embeds", () => {
  assert.doesNotMatch(dataSource, /[^!]groups\(name\)/);
  assert.doesNotMatch(dataSource, /[^!]attendance_records\(/);
  assert.doesNotMatch(dataSource, /[^!]care_followups\(/);
});

test("group leader query uses the explicit leader relationship", () => {
  assert.match(dataSource, /leader:members!groups_leader_member_id_fkey\(name\)/);
  assert.match(dataSource, /leader_member_id/);
});

test("schema includes member link request workflow", () => {
  assert.match(schemaSource, /create table member_link_requests/);
  assert.match(schemaSource, /member_link_requests_one_pending_per_requester_idx/);
  assert.match(schemaSource, /users can create their own link requests/);
  assert.match(dataSource, /member_link_requests/);
});

test("first-login onboarding does not auto-link or auto-admin new Google users", () => {
  assert.doesNotMatch(dataSource, /\.update\(\{ auth_user_id: user\.id, role \}\)/);
  assert.match(dataSource, /status: "new"/);
  assert.match(dataSource, /needsOnboarding: true/);
  assert.match(onboardingSource, /t\("registrationLinkTitle"\)/);
  assert.match(onboardingSource, /t\("registrationNoteInstructions"\)/);
  assert.match(onboardingSource, /name="note"/);
  assert.doesNotMatch(onboardingSource, /name="targetMemberId"/);
  assert.doesNotMatch(onboardingSource, /members\.filter|onboarding-candidate-list/);
  assert.match(globalCssSource, /position: sticky;[\s\S]*bottom: 12px/);
});

test("schema allows admin-routed link requests while tightening member reads", () => {
  assert.match(schemaSource, /target_member_id uuid references members/);
  assert.match(schemaSource, /current_member_id\(\)/);
  assert.match(schemaSource, /current_member_status\(\) = 'new'/);
  assert.match(schemaSource, /auth_user_id is null/);
  assert.match(schemaSource, /users can create their own pending member profile/);
  assert.match(schemaSource, /and role = 'member'/);
  assert.match(schemaSource, /and status = 'new'/);
  assert.match(schemaSource, /authorized users can read attendance records/);
});

test("admins get a visible pending link request notification", () => {
  assert.match(appGateSource, /AdminNotificationBar/);
  assert.match(appGateSource, /pendingLinkRequests\.length/);
  assert.match(appGateSource, /isActionableLinkRequest/);
  assert.match(appGateSource, /\/permissions#link-requests/);
});

test("link request decisions support rejection and new member creation", () => {
  assert.match(actionsSource, /\.maybeSingle\(\)/);
  assert.match(actionsSource, /요청이 이미 정리되었습니다/);
  assert.match(actionsSource, /교적 연결 요청이 거절되었습니다/);
  assert.match(actionsSource, /member\.create_for_link_request/);
  assert.match(actionsSource, /parsed\.createTargetMode === "existing"/);
  assert.match(actionsSource, /target_member_id: targetMemberId/);
  assert.match(actionsSource, /이미 다른 Google 계정에 연결된 교적입니다/);
  assert.match(actionsSource, /member_link_request\.reopen/);
  assert.match(dashboardSource, /t\("uiTargetMember"\)/);
  assert.match(dashboardSource, /defaultValue=\{request\.targetMemberId \?\? ""\}/);
  assert.match(dashboardSource, /t\("uiChangeTarget"\)/);
  assert.match(dashboardSource, /t\("uiCreateLinked"\)/);
  assert.match(dashboardSource, /t\("uiReviewDeclined"\)/);
  assert.match(dashboardSource, /reopenMemberLinkRequest/);
  assert.match(memberDetailSource, /rejectedLinkRequest/);
  assert.match(memberLinkAdminPolicySource, /owners and admins can update link requests/);
});

test("member permanent delete follows role hierarchy and is audited", () => {
  assert.match(actionsSource, /deleteMemberPermanently/);
  assert.match(actionsSource, /restoreDeletedAuthUser/);
  assert.match(actionsSource, /requestDeletedAuthUserRestore/);
  assert.match(actionsSource, /member\.restore_deleted_auth_user/);
  assert.match(actionsSource, /getAuthorizedCurrentMember\("members:write"\)/);
  assert.match(actionsSource, /getAuthorizedCurrentMember\("roles:manage"\)/);
  assert.match(actionsSource, /canDeleteMemberRole/);
  assert.match(actionsSource, /member\.permanent_delete/);
  assert.match(actionsSource, /cascadingRecords/);
  assert.match(actionsSource, /closedPendingLinkRequests/);
  assert.match(actionsSource, /deleted_auth_users/);
  assert.match(actionsSource, /member\.auth_user_id/);
  assert.match(actionsSource, /deletedAuthBlockPayload/);
  assert.match(actionsSource, /deletedAuthUserError\.code !== "23505"/);
  assert.doesNotMatch(actionsSource, /\.from\("deleted_auth_users"\)\.upsert/);
  assert.match(actionsSource, /deletedCount !== 1/);
  assert.match(dataSource, /getDeletedAuthUserBlock/);
  assert.match(dataSource, /getDeletedAuthUsers/);
  assert.match(dataSource, /\.not\("restore_requested_at", "is", null\)/);
  assert.match(appPageDataSource, /deletedAuthUsers/);
  assert.match(dashboardSource, /t\("uiRecovery"\)/);
  assert.match(dashboardSource, /restoreDeletedAuthUser/);
  assert.match(dashboardSource, /restoreRequestedAt/);
  assert.match(dashboardSource, /restoreRequestNote/);
  assert.match(errorPanelSource, /allowRestoreRequest = code === "account_deleted"/);
  assert.match(appGateSource, /code=\{data.errorCode \?\? "unavailable"\}/);
  assert.match(dashboardSource, /t\("uiRestore"\)/);
  assert.match(dataSource, /이전에 삭제된 멤버 계정/);
  assert.match(dataSource, /다시 활성화가 필요하면 Newavely 운영 관리자에게 연락해주세요/);
  assert.match(dataSource, /현재 비활성화되어 로그인할 수 없습니다/);
  assert.match(errorPanelSource, /dataLoadAccountTitle/);
  assert.doesNotMatch(appGateSource, /data.message.includes/);
  assert.match(schemaSource, /create table deleted_auth_users/);
  assert.match(schemaSource, /authorized users can delete lower role members/);
  assert.match(deleteRolePoliciesSource, /authorized users can delete lower role members/);
  assert.match(deleteRolePoliciesSource, /leaders can delete groups/);
  assert.match(staffLeaderParitySource, /current_member_role\(\) in \('owner', 'admin', 'leader', 'staff'\)/);
  assert.match(staffLeaderParitySource, /when 'staff' then 3/);
  assert.match(deletedAuthUserBlocksSource, /member\.permanent_delete\.backfill/);
  assert.match(deletedAuthUserBlocksSource, /deleted_auth_users/);
  assert.match(deletedAuthRestoreRequestsSource, /restore_requested_at/);
  assert.match(deletedAuthRestoreRequestsSource, /deleted auth users can request restore/);
  assert.match(memberDeletePolicySource, /owners can delete members/);
  assert.match(dashboardSource, /t\("uiPermanentDelete"\)/);
});

test("schema supports owner role above admin and assistant role below soonjang", () => {
  assert.match(schemaSource, /create type member_role as enum \('owner', 'admin', 'leader', 'staff', 'assistant', 'welcome', 'member'\)/);
  assert.match(actionsSource, /owner:manage/);
  assert.match(dashboardSource, /최고 관리자/);
  assert.match(ownerRoleMigrationSource, /alter type member_role add value if not exists 'owner'/);
  assert.match(welcomeTeamRoleSource, /alter type member_role add value if not exists 'welcome'/);
  assert.match(assistantRoleSource, /alter type member_role add value if not exists 'assistant' after 'staff'/);
  assert.match(ownerRolePoliciesSource, /set role = 'owner'/);
});

test("stale member link request cleanup closes orphaned pending requests", () => {
  assert.match(staleLinkCleanupSource, /update member_link_requests/);
  assert.match(staleLinkCleanupSource, /status = 'rejected'/);
  assert.match(staleLinkCleanupSource, /not exists/);
});

test("management pages keep operator workflow anchors while opening task-specific views", () => {
  const views = readFileSync(new URL("../src/components/page-views.tsx", import.meta.url), "utf8");
  assert.match(views, /aria-label=\{t\("editorPageSections"\)\}/);
  assert.match(views, /hidden=\{active !== view\}/);
  for (const id of ["member-list", "attendance-checklist", "link-requests"]) {
    assert.ok(dashboardSource.includes(`<PageView view="${id}">`));
    assert.ok(dashboardSource.includes(`id="${id}"`));
  }
  for (const id of ["basic-info", "care-followups"]) {
    assert.ok(memberDetailSource.includes(`<PageView view="${id}">`));
    assert.ok(memberDetailSource.includes(`id="${id}"`));
  }
});

test("primary navigation uses decorative line icons and keeps translated labels", () => {
  for (const [, href] of navigationSource.matchAll(/\{\s*href: "(\/[^"]*)", label:/g)) {
    if (href === "/worship") continue;
    assert.ok(mobileAwareNavSource.includes(`"${href}": `), `missing icon for ${href}`);
  }
  assert.match(mobileAwareNavSource, /<MinistryDisclosure className="nav-worship-teams" icon=\{ListChecks\}/);
  assert.match(mobileAwareNavSource, /<Icon className="nav-icon"[^>]*aria-hidden="true"/);
  assert.match(mobileAwareNavSource, /messageKey = navItemMessageKey\(item\)/);
  assert.match(mobileAwareNavSource, /t\(messageKey\)/);
  assert.doesNotMatch(mobileAwareNavSource, /getSectionEmoji/);
  assert.match(globalCssSource, /\.nav-list \.nav-icon\s*\{[^}]*color: var\(--accent\)/);
});

test("page and section accents preserve labels", () => {
  assert.match(uiEmojisSource, /getPageEmoji/);
  assert.match(uiEmojisSource, /getSectionEmoji/);
  assert.match(uiEmojisSource, /캘린더: "🗓️"/);
  assert.match(sectionNavSource, /section-nav-emoji/);
  assert.match(dashboardSource, /page-title-emoji/);
  assert.match(memberDetailSource, /ProfileAvatarEditor/);
  assert.match(globalCssSource, /\.page-title-emoji/);
  assert.match(globalCssSource, /\.section-nav-emoji/);
});

test("dashboard exposes roster insight sections for operators", () => {
  assert.match(dashboardSource, /buildDashboardInsights/);
  assert.match(dashboardSource, /t\("uiSummary"\)/);
  assert.match(dashboardSource, /StatisticsBarCard/);
  assert.match(dashboardSource, /buildStatisticsSummary/);
  assert.match(dashboardSource, /upcomingBirthdays/);
  assert.match(dashboardSource, /이번달/);
  assert.match(dashboardSource, /다음달/);
  assert.doesNotMatch(dashboardSource, /월별 생일자|view="birthday-overview"|id: "birthday-overview"/);
  assert.match(dashboardSource, /t\("uiGroups"\)/);
  assert.match(dashboardSource, /t\("uiMinistries"\)/);
  assert.match(dashboardSource, /t\("uiJobs"\)/);
  assert.match(dashboardSource, /t\("uiAges"\)/);
  assert.match(dashboardSource, /buildBirthdayMonths/);
  assert.match(dashboardSource, /buildGroupRosters/);
  assert.match(dashboardSource, /buildMinistryRosters/);
  assert.match(dashboardSource, /buildJobDistribution/);
  assert.match(dashboardSource, /buildAgeDistribution/);
  assert.match(dashboardSource, /t\("uiRecentWorship"\)/);
  assert.match(dashboardSource, /t\("uiAvgWorship"\)/);
  assert.match(dashboardSource, /t\("uiRecentGroup"\)/);
  assert.match(dashboardSource, /t\("uiAvgGroup"\)/);
  assert.match(appPageDataSource, /buildDashboardGroupAttendanceSummary/);
  assert.doesNotMatch(dashboardSource, /buildDashboardGroupAttendanceRates/);
  assert.match(globalCssSource, /dashboard-insights/);
  assert.match(globalCssSource, /statistics-panel/);
  assert.match(globalCssSource, /upcoming-birthday-grid/);
  assert.match(globalCssSource, /mini-roster-card/);
  assert.match(globalCssSource, /group-attendance-metrics/);
});

test("attendance check screen summarizes selected group worship and group attendance", () => {
  assert.match(dashboardSource, /attendanceCss\.rosterHeading/);
  assert.match(dashboardSource, /attendanceOverviewRows/);
  assert.match(dashboardSource, /attendanceOverviewTitleOrder/);
  assert.match(dashboardSource, /function getAttendanceOverviewEvents/);
  assert.match(dashboardSource, /getAttendanceOverviewEvents\(sameDateEvents, selectedAttendanceEvent\?\.id\)/);
  assert.match(dashboardSource, /attendanceOverviewStats\.map\(\(\{ event, presentCount, expectedCount, expectedPresent \}\)/);
  assert.match(dashboardSource, /statuses\.some\(\(\{ status, event \}\) => attendanceFilter === "unrecorded"\s*\? unrecorded\(member, event\) && expectsAttendance\(member, event\.eventDate\)/);
  assert.match(dashboardSource, /status === attendanceFilter && \(status !== "absent" \|\| \(!unrecorded\(member,event\) && expectsAttendance\(member, event\.eventDate\)\)\)/);
  assert.match(dashboardSource, /const unrecorded = \(member: Member, event: AttendanceEvent\) => !member\.attendanceHistory\.some\(record => record\.eventId === event\.id\)/);
  assert.match(dashboardSource, /attendanceGroupId === "unassigned" \? !member\.groupId : member\.groupId === attendanceGroupId/);
  assert.match(dashboardSource, /attendanceGroupOptions/);
  assert.match(dashboardSource, /<select value=\{attendanceGroupId\}/);
  assert.match(dashboardSource, /attendanceGroupOptions\.map/);
  assert.match(dashboardSource, /const isWelcomeAttendanceOnly = !canManageAttendance && canManageAttendanceExtraCounts/);
  assert.match(dashboardSource, /pinned-attendance-total/);
  assert.match(dashboardSource, /title=\{t\("uiDetailedStats"\)\}/);
  assert.match(dashboardSource, /const worshipEventIdsForDate = sameDateEvents\.filter/);
  assert.match(dashboardSource, /isPresentForAnyEvent\(member, worshipEventIdsForDate\)/);
  assert.match(dashboardSource, /<AttendanceFollowup members=\{activeMembers\}/);
  assert.match(attendanceFollowupUi, /buildAttendanceFollowup/);
  assert.match(dashboardSource, /<AttendanceExtraCounts/);
  assert.match(dashboardSource, /t\("atExtra"\)/);
  assert.match(dashboardSource, /toggleLeaderExtraAttendance/);
  assert.match(dashboardSource, /communityLeaderRoleLabels/);
  assert.match(dashboardSource, /className=\{attendanceCss\.leaderRow\}/);
  assert.match(dashboardSource, /leaderRole \|\| \(communityLeaderGroup && member\.groupId === communityLeaderGroup\.id\)/);
  assert.match(dashboardSource, /t\("atNeedRole"\)/);
  assert.match(actionsSource, /supabase\.rpc\("set_leader_attendance"/);
  assert.match(actionsSource, /attendance:extras:write/);
  assert.match(dashboardSource, /t\("atCheckFailed"\)/);
  assert.match(communityLeaderAttendanceRolesSource, /community_leader_role/);
  assert.match(dashboardSource, /!isWelcomeAttendanceOnly && hasExplicitAttendanceSelection/);
  assert.match(dashboardSource, /<AttendanceMemberTrigger/);
  assert.match(dashboardSource, /<AttendanceMemberDialog/);
  assert.match(dashboardSource, /AttendanceReasonModal/);
  assert.match(dashboardSource, /const modalEvents = memberDate \? attendanceEvents\.filter\(event => event\.eventDate === memberDate[\s\S]*?: attendanceCheckEvents;/);
  assert.match(dashboardSource, /<AttendanceMemberDialog[\s\S]*selected=\{attendanceMemberModal\.followup \? \[\] : modalEvents\}/);
  assert.match(dashboardSource, /<AttendanceReasonModal\s+attendanceDate=\{memberDate \?\? attendanceDate\}\s+attendanceEvents=\{modalEvents\}/);
  assert.match(dashboardSource, /snapshot-grid-row snapshot-member-row/);
  assert.match(dashboardSource, /snapshot-member-name/);
  assert.match(dashboardSource, /snapshot-status-button/);
  assert.match(dashboardSource, /handleToggleAttendanceEvent/);
  assert.match(dashboardSource, /setAttendanceMemberModal/);
  assert.match(dashboardSource, /onReason=\{canManageAttendance/);
  assert.match(dashboardSource, /<AttendanceReasonFields/);
  assert.match(globalCssSource, /group-attendance-snapshot/);
  assert.match(globalCssSource, /snapshot-mini-metrics/);
  assert.match(globalCssSource, /\.snapshot-grid-row/);
  assert.doesNotMatch(globalCssSource, /\.snapshot-member-row \{\s*display: contents/s);
  assert.doesNotMatch(globalCssSource, /\.group-attendance-snapshot-grid\.two-events\s*\{\s*grid-template-columns/s);
  assert.match(globalCssSource, /grid-template-columns: repeat\(4, minmax\(64px, 1fr\)\)/);
  assert.match(globalCssSource, /attendance-group-strip/);
  assert.match(globalCssSource, /snapshot-member-name/);
  assert.match(globalCssSource, /snapshot-status-button/);
  assert.match(globalCssSource, /attendance-member-modal/);
  assert.match(globalCssSource, /attendance-modal-reason-form/);
  assert.match(globalCssSource, /snapshot-status\.present/);
});

test("dashboard metric cards use role-independent server metrics", () => {
  assert.match(appPageDataSource, /export function buildDashboardMetrics/);
  assert.match(appPageDataSource, /export function buildGlobalAppStats/);
  assert.match(dataSource, /export async function getPublicDashboardData/);
  assert.match(dataSource, /get_public_dashboard_members/);
  assert.match(dataSource, /get_public_dashboard_groups/);
  assert.match(dataSource, /get_public_permission_role_counts/);
  assert.match(appPageDataSource, /needsPublicDashboard = page === "attendance"/);
  assert.match(appPageDataSource, /\["dashboard", "groups", "calendar", "permissions"\]\.includes\(page\)/);
  assert.match(appPageDataSource, /\[dashboardData, sharedDashboardData\] = await Promise.all/);
  assert.match(appPageDataSource, /getPublicDashboardData\(supabase, options.attendanceEventId, dashboardPromise.then/);
  assert.match(appPageDataSource, /publicDashboardData = sharedDashboardData \?\? dashboardData/);
  assert.match(appPageDataSource, /isMissingPublicDashboardDataRpc/);
  assert.match(appPageDataSource, /code === "PGRST202"/);
  assert.match(appPageDataSource, /globalStats = buildGlobalAppStats\(/);
  assert.match(operationsPageSource, /buildOperationsOverview\(ready\)/);
  assert.doesNotMatch(operationsPageSource, /ready\.(members|attendanceEvents|globalStats)/);
  assert.match(appPageDataSource, /metrics: globalStats\.dashboardMetrics/);
  assert.match(dashboardSource, /globalStats\?: GlobalAppStats/);
  assert.match(dashboardSource, /statisticsSummary = dashboardInsights\.statisticsSummary/);
  assert.match(appPageDataSource, /globalStats\.groupAttendanceSummary/);
  assert.match(readFileSync(new URL("../src/app/permissions/page.tsx", import.meta.url), "utf8"), /readyData.globalStats.permissions.roleCounts/);
  assert.match(dashboardSource, /metrics\.totalMembers/);
  assert.match(dashboardSource, /attendanceCell\(worship, sundays\[index \+ 1\]\?\.worship\)/);
});

test("app page data avoids avoidable serial fetches", () => {
  assert.match(dataSource, /Promise\.all\(\[\s*options.attendanceEvents === false/);
  assert.match(dataSource, /existingEvents \? existingEvents.then/);
  assert.match(dataSource, /supabase\.rpc\("get_public_dashboard_groups"\)/);
  assert.match(dataSource, /supabase\.rpc\("get_public_dashboard_members"\)/);
  assert.match(dataSource, /supabase\.rpc\("get_public_permission_role_counts"\)/);
  assert.match(appPageDataSource, /type AppPageKind =/);
  assert.match(appPageDataSource, /const page = options\.page \?\? "dashboard"/);
  assert.match(appPageDataSource, /const shouldLoadCustomFields = page === "profile" \|\| page === "member-detail"/);
  assert.match(appPageDataSource, /const shouldLoadImportantLinks = page === "links"/);
  assert.match(appPageDataSource, /page === "dashboard" \? getMemberStatusMessages\(supabase\)/);
  assert.match(appPageDataSource, /const \[\s*allCustomFieldDefinitions,\s*deletedAuthUsers,\s*importantLinks,\s*memberStatusMessages,\s*adminFeedbackMessages,\s*memberLinkRequests,\s*calendarEvents,\s*attendanceExtraCounts,\s*\] = await Promise\.all/);
  assert.match(appPageDataSource, /page === "audit" && canManageRoles \? getAuditLogs\(supabase\) : undefined/);
  assert.match(homePageSource, /await getHomePageData\(\)/);
  assert.match(profilePageSource, /getAppPageData\(\{ page: "profile" \}\)/);
  assert.match(feedbackPageSource, /getAppPageData\(\{ page: "feedback", feedbackWindow:\{filter,page\} \}\)/);
  assert.doesNotMatch(globalCssSource, /cdn\.jsdelivr\.net/);
  assert.match(globalCssSource, /content-visibility: auto/);
});

test("common aggregate stats use unscoped server data while pages receive scoped members", () => {
  assert.match(publicDashboardDataSource, /security definer/);
  assert.match(publicDashboardDataSource, /grant execute on function get_public_dashboard_members\(\) to authenticated/);
  assert.match(publicPermissionRoleCountsSource, /create or replace function get_public_permission_role_counts\(\)/);
  assert.match(publicPermissionRoleCountsSource, /returns table \(\s*role member_role,\s*member_count bigint\s*\)/);
  assert.match(publicPermissionRoleCountsSource, /coalesce\(m\.email, ''\) not ilike '%@merged\.local'/);
  assert.match(publicPermissionRoleCountsSource, /coalesce\(\(m\.custom_fields ->> 'test_account'\)::boolean, false\) = false/);
  assert.match(publicPermissionRoleCountsSource, /grant execute on function get_public_permission_role_counts\(\) to authenticated/);
  assert.match(publicDashboardDataSource, /jsonb_build_object\(\s*'english_name'/);
  assert.match(publicDashboardDataSource, /'test_account', m\.custom_fields -> 'test_account'/);
  assert.doesNotMatch(publicDashboardDataSource, /'phone'/);
  assert.match(publicDashboardCommunityLeaderRoleSource, /get_public_dashboard_members/);
  assert.match(publicDashboardCommunityLeaderRoleSource, /'community_leader_role', m\.custom_fields -> 'community_leader_role'/);
  assert.match(schemaSource, /'community_leader_role', m\.custom_fields -> 'community_leader_role'/);
  assert.match(testAccountStatsExclusionSource, /get_public_dashboard_members/);
  assert.match(testAccountStatsExclusionSource, /'test_account', m\.custom_fields -> 'test_account'/);
  assert.match(testAccountStatsExclusionSource, /coalesce\(\(m\.custom_fields ->> 'test_account'\)::boolean, false\) = false/);
  assert.match(appPageDataSource, /const isWelcomeAttendancePage = currentMember\.role === "welcome" && page === "attendance"/);
  assert.match(appPageDataSource, /let scopedMembers = isWelcomeAttendancePage \|\| fullCheck\s*\?\s*publicDashboardData\.members\s*:\s*scopeMembersForRole/);
  assert.match(appPageDataSource, /members: scopedMembers/);
  assert.match(appPageDataSource, /publicDashboardData\.members/);
  assert.match(appPageDataSource, /publicDashboardData\.groups/);
  assert.match(appPageDataSource, /createServiceRoleClient/);
  assert.match(appPageDataSource, /getServiceRolePermissionCounts/);
  assert.match(appPageDataSource, /select\("role, email, status, custom_fields"\)\.neq\("status", "inactive"\)/);
  assert.match(appPageDataSource, /customFields\.test_account === true/);
  assert.match(appPageDataSource, /isStatsExcludedMember/);
  assert.match(appPageDataSource, /permissionRoleCounts = page === "permissions"\s*\? \(await getServiceRolePermissionCounts\(\)\) \?\? publicPermissionRoleCounts/);
  assert.match(appPageDataSource, /globalStats,/);
  assert.match(appPageDataSource, /statisticsSummary: needsDashboard \? dashboardInsights\.statisticsSummary/);
  assert.match(appPageDataSource, /dashboardInsights = buildDashboardInsights\(needsDashboard \|\| page === "calendar" \? activeMembers/);
  assert.match(appPageDataSource, /groupPage: buildGroupPageStats\(needsGroups \? activeMembers/);
  assert.match(appPageDataSource, /attendance: \{/);
  assert.match(dashboardSource, /globalStats\?\.groupPage/);
  assert.match(dashboardSource, /globalStats\?\.attendance/);
  const summary = appPageDataSource.split("export function buildOperationsOverview")[1].split("export type OperationsOverview")[0];
  assert.match(summary, /dashboardInsights: \{ statisticsSummary, groupRosters, ministryRosters, jobDistribution, ageDistribution \}/);
  assert.doesNotMatch(summary, /memberStatusMessages|birthdayMonths|upcomingBirthdays/);
  assert.match(summary, /!member\.attendanceHistoryHidden && member\.status === "care"/);
  assert.match(dashboardSource, /groupAttendanceStats = attendanceStats\?\.groupAttendanceStats \?\?/);
  assert.match(dashboardSource, /displayAggregateGroupStats/);
});

test("attendance extra counts are stored with restricted welcome team access", () => {
  assert.match(schemaSource, /create table attendance_extra_counts/);
  assert.match(schemaSource, /event_date date primary key/);
  assert.match(schemaSource, /clergy_count integer not null default 0/);
  assert.match(schemaSource, /team_leader_count integer not null default 0/);
  assert.match(schemaSource, /visitor_count integer not null default 0/);
  assert.match(schemaSource, /new_family_count integer not null default 0/);
  assert.match(schemaSource, /note text/);
  assert.match(schemaSource, /alter table attendance_extra_counts enable row level security/);
  assert.match(schemaSource, /current_member_role\(\) in \('owner', 'admin', 'welcome'\)/);
  assert.match(attendanceExtraCountsSource, /create table if not exists attendance_extra_counts/);
  assert.match(attendanceExtraCountsSource, /note text/);
  assert.match(attendanceExtraNotesSource, /add column if not exists note text/);
  assert.match(attendanceExtraCountsSource, /public\.current_member_role\(\) in \('owner', 'admin', 'welcome'\)/);
});

test("attendance extra counts load through page data and save through a separate permission", () => {
  assert.match(dataSource, /export async function getAttendanceExtraCounts/);
  assert.match(dataSource, /\.from\("attendance_extra_counts"\)/);
  assert.match(appPageDataSource, /attendanceExtraCounts: AttendanceExtraCount\[\]/);
  assert.match(appPageDataSource, /hasPermission\(currentMember\.role, "attendance:read"\)/);
  assert.match(appPageDataSource, /getServiceRoleAttendanceExtraCounts/);
  assert.match(appPageDataSource, /getServiceRoleAttendanceExtraCounts\(\)\.then/);
  assert.match(appPageDataSource, /getAttendanceExtraCounts\(supabase\)/);
  assert.match(actionsSource, /attendanceExtraCountSchema/);
  assert.match(actionsSource, /note: z\.string\(\)\.trim\(\)\.max\(500/);
  assert.match(actionsSource, /getAuthorizedCurrentMember\("attendance:extras:write"\)/);
  assert.match(actionsSource, /\.from\("attendance_extra_counts"\)/);
  assert.match(actionsSource, /note: parsed\.note \|\| null/);
  assert.match(actionsSource, /attendance_extra_counts\.update/);
  assert.match(actionsSource, /metadata: \{ eventDate: parsed\.eventDate \}/);
  assert.doesNotMatch(actionsSource, /attendance_extra_counts\.update[\s\S]{0,240}targetId: parsed\.eventDate/);
  assert.match(dataSource, /new_family_count, note, updated_by_member_id/);
  assert.match(dataSource, /note: String\(row\.note \?\? ""\)/);
  assert.match(dashboardSource, /canManageAttendanceExtraCounts/);
  assert.match(dashboardSource, /attendanceExtraValues = \{[\s\S]*note:/);
  assert.match(attendanceExtraUi, /name="note"/);
  assert.match(attendanceExtraUi, /t\("atExtraNote"\)/);
  assert.match(dashboardSource, /canReadAttendanceTotals/);
  assert.match(dashboardSource, /\{canReadAttendanceTotals \? \(/);
  assert.match(dashboardSource, /attendance-total-panel/);
  assert.match(dashboardSource, /totalAttendanceWithExtras/);
  assert.match(dashboardSource, /combinedAttendanceEventIdsForDate/);
  assert.match(dashboardSource, /youthWorshipAttendanceTotal/);
  assert.match(dashboardSource, /youthGroupMeetingAttendanceTotal/);
  assert.match(dashboardSource, /canManageAttendanceExtraCounts && \(/);
});

test("primary navigation hides pages without the current role permission", () => {
  const renderNav = readFileSync(new URL("../src/lib/supabase/render-navigation.ts", import.meta.url), "utf8");
  assert.match(layoutSource, /role: navRole, signedIn[\s\S]*?await Promise\.all\(\[\s*cookies\(\), getRenderNavigation\(\), getSeasonalSetting\(\)/);
  assert.match(renderNav, /if \(!isRegisteredMember\(data\)\) return \{ role: null, signedIn: true \}/);
  assert.match(renderNav, /getVisibleNavItems\(role, access, spaceEnabled, teams \?\? \[\], worship\?\.duties \?\? \[\], worship\?\.shared\)/);
  assert.match(layoutSource, /<NavigationMenu items=\{visibleNavItems\}/);
  assert.match(navigationSource, /\{ href: "\/calendar", label: "캘린더", section: "quick" \}/);
  assert.match(navigationSource, /requiredPermission: "new-family:read"/);
  assert.match(navigationSource, /requiredPermission: "attendance:read"/);
  assert.match(navigationSource, /requiredPermission: "roles:manage"/);
  assert.match(navigationSource, /href: "\/members"[\s\S]*hiddenForRoles: \["assistant", "welcome", "member"\]/);
  assert.match(navigationSource, /href: "\/groups"[\s\S]*hiddenForRoles: \["assistant", "welcome", "member"\]/);
  assert.match(navigationSource, /return availableItems\.filter/);
  assert.match(navigationSource, /item\.hiddenForRoles\?\.includes\(role\)/);
  assert.match(navigationSource, /hasPermission\(role, item\.requiredPermission\)/);
  assert.doesNotMatch(mobileAwareNavSource, /const navItems = \[/);
});

test("calendar page is available to every role with shared birthdays and worship events", () => {
  assert.match(appPageDataSource, /\| "calendar"/);
  assert.match(calendarPageSource, /getAppPageData\(\{ page: "calendar" \}\)/);
  assert.match(calendarPageSource, /<CalendarPageContent/);
  assert.match(dashboardSource, /export function CalendarPageContent/);
  assert.match(appPageDataSource, /shouldLoadCalendarEvents = page === "calendar"/);
  assert.match(dataSource, /getCalendarEvents/);
  assert.match(actionsSource, /createCalendarEvent/);
  assert.match(actionsSource, /updateCalendarEvent/);
  assert.match(actionsSource, /deleteCalendarEvent/);
  assert.match(actionsSource, /getAuthorizedCurrentMember\("roles:manage"\)/);
  assert.match(dashboardSource, /globalStats\?\.dashboardInsights\.birthdayMonths/);
  assert.match(dashboardSource, /event\.title !== "주일 예배"/);
  assert.match(dashboardSource, /day\.date\.getDay\(\) === 0/);
  assert.match(dashboardSource, /hasPermission\(user\.role, "roles:manage"\)/);
  assert.match(dashboardSource, /calendarEvents = \[\]/);
  assert.match(dashboardSource, /calendarAddEvent/);
  assert.match(dashboardSource, /selectedCalendarDateKey/);
  assert.match(dashboardSource, /<CalendarDayAgenda/);
  assert.match(dashboardSource, /<CalendarMonthAgenda/);
  assert.match(schemaSource, /create table calendar_events/);
  assert.match(calendarEventsSource, /alter table calendar_events enable row level security/);
  assert.match(calendarEventsSource, /owners and admins can insert calendar events/);
  const workspace = readFileSync(new URL("../src/components/calendar-workspace.tsx", import.meta.url), "utf8");
  const calendarCss = readFileSync(new URL("../src/components/calendar-workspace.module.css", import.meta.url), "utf8");
  assert.match(workspace, /aria-pressed=\{day.dateKey === selected\}/);
  assert.match(workspace, /aria-current=\{day.isToday \? "date" : undefined\}/);
  assert.match(workspace, /data-tab-swipe/);
  assert.match(calendarCss, /grid-template-columns: repeat\(7, minmax\(0, 1fr\)\)/);
  assert.match(calendarCss, /var\(--interaction-solid\)/);
});

test("global styles include sharper control radius pass", () => {
  assert.match(globalCssSource, /Sharper UI pass/);
  assert.match(globalCssSource, /\.primary-button,[\s\S]*\.event-chip \{[\s\S]*border-radius: 4px/);
  assert.match(globalCssSource, /\.status-pill,[\s\S]*\.permission-chip,[\s\S]*\.progress span \{[\s\S]*border-radius: 4px/);
  assert.match(globalCssSource, /\.topbar-actions \{[\s\S]*align-items: center/);
  assert.match(globalCssSource, /\.panel-heading \{[\s\S]*align-items: flex-start/);
  assert.match(globalCssSource, /\.section-nav-links \{[\s\S]*align-items: center/);
  assert.match(globalCssSource, /\.attendance-card \{[\s\S]*minmax\(140px, 0\.55fr\)/);
  assert.match(globalCssSource, /\.attendance-type-actions \{[\s\S]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(globalCssSource, /\.attendance-card \.attendance-type-actions \{[\s\S]*repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(globalCssSource, /\.attendance-toggle/);
  assert.doesNotMatch(globalCssSource, /\.topbar-actions \{[\s\S]{0,120}align-items: end/);
});

test("member detail opens as a centered modal from the roster", () => {
  assert.match(dashboardSource, /member-list-layout/);
  assert.match(dashboardSource, /member-list-table/);
  assert.match(dashboardSource, /member-detail-backdrop/);
  assert.match(dashboardSource, /member-detail-modal/);
  assert.match(dashboardSource, /<ManagementDialog id="member-detail"/);
  assert.match(dashboardSource, /dialog\.showModal\(\)/);
  assert.match(dashboardSource, /member-detail-actions/);
  assert.match(dashboardSource, /member-delete-zone/);
  assert.match(dashboardSource, /member-delete-actions/);
  assert.match(dashboardSource, /setSelectedMemberId\(""\)/);
  assert.match(dashboardSource, /memberDetailMessageMemberId/);
  assert.match(dashboardSource, /setMemberDetailMessageMemberId\(null\)/);
  assert.match(dashboardSource, /memberDetailMessageMemberId === selectedMember\.id/);
  assert.match(dashboardSource, /selected-row/);
});

test("attendance checklist uses roster members and exposes search filters", () => {
  assert.doesNotMatch(dataSource, /\.limit\(12\)/);
  assert.match(dataSource, /\.order\("event_date", \{ ascending: false \}\)[\s\S]*\.order\("title", \{ ascending: true \}\)/);
  assert.match(dashboardSource, /isAttendanceRosterMember/);
  assert.match(dashboardSource, /getAttendanceVisibleGroups/);
  assert.match(dashboardSource, /attendanceVisibleGroups/);
  assert.match(appPageDataSource, /getAttendanceVisibleGroups/);
  assert.match(appPageDataSource, /attendanceGroupIds/);
  assert.match(dashboardSource, /\.filter\(isAttendanceRosterMember\)/);
  assert.match(appPageDataSource, /\.filter\(isAttendanceRosterMember\)/);
  assert.match(dashboardSource, /!isMergedPlaceholderMember\(member\)/);
  assert.match(dashboardSource, /attendanceSearchQuery/);
  assert.match(dashboardSource, /attendanceGroupId/);
  assert.match(dashboardSource, /requestedAttendanceGroupId/);
  assert.match(dashboardSource, /buildAttendanceHref/);
  assert.match(dashboardSource, /eventSearchQuery/);
  assert.match(dashboardSource, /eventDateOptions/);
  assert.match(dashboardSource, /filteredEventDateOptions/);
  assert.match(dashboardSource, /useSearchParams/);
  assert.match(dashboardSource, /hasExplicitAttendanceSelection/);
  assert.match(dashboardSource, /readAttendanceEventIds/);
  assert.match(dashboardSource, /useAttendanceReadState\(user.id, attendanceEvents, explicitAttendanceEventId\)/);
  assert.match(dashboardSource, /unreadAttendanceEventIds/);
  assert.match(dashboardSource, /hasUnread \? "● " : ""/);
  assert.match(dashboardSource, /id="attendance-stats"/);
  const statsPanel = dashboardSource.match(/<DisclosurePanel\s+id="attendance-stats-details"[^>]*>/)?.[0];
  assert.ok(statsPanel);
  assert.doesNotMatch(statsPanel, /defaultOpen/);
  assert.match(globalCssSource, /attendance-page-flow/);
  assert.match(globalCssSource, /\.attendance-page-flow #attendance-stats-details/);
  assert.match(appPageDataSource, /eventGroupTrend/);
  assert.match(attendanceFollowupUi, /streakMinimum/);
  assert.match(dashboardSource, /dailyTrendPoints/);
  assert.match(dashboardSource, /AttendanceLineChart/);
  assert.match(globalCssSource, /attendance-line-detail/);
  assert.match(dashboardSource, /attendance-compare-row/);
  assert.match(dashboardSource, /onClick=\{\(\) => setStatsGroupId\(group\.id\)\}/);
  assert.match(globalCssSource, /attendance-kpi-strip/);
  assert.match(globalCssSource, /attendance-insight-grid/);
  assert.match(globalCssSource, /attendance-trend-track:hover \.attendance-hover-card/);
  assert.match(dashboardSource, /sameDateEvents/);
  assert.doesNotMatch(dashboardSource, /id="attendance-events"/);
  assert.match(dashboardSource, /attendance-check-toolbar/);
  assert.match(globalCssSource, /attendance-check-toolbar/);
  assert.match(dashboardSource, /attendanceCheckEvents/);
  assert.doesNotMatch(dashboardSource, /출석 종류/);
  assert.doesNotMatch(dashboardSource, /attendance-mode-switcher/);
  assert.doesNotMatch(globalCssSource, /attendance-mode-switcher/);
  assert.match(dashboardSource, /<option value="">\{t\("atChooseDate"\)\}/);
  assert.match(dashboardSource, /id="attendance-stats"[\s\S]*id="attendance-create"[\s\S]*id="attendance-checklist"/);
  assert.match(dashboardSource, /주일 예배[\s\S]*순모임/);
  assert.match(dashboardSource, /event-create-note/);
  assert.match(dashboardSource, /t\("uiEventHelp"\)/);
  assert.match(dashboardSource, /attendanceOverviewEvents\.length === 0/);
  assert.match(dashboardSource, /attendance-check-list/);
  assert.match(dashboardSource, /attendance-card/);
  assert.match(dashboardSource, /attendance-type-actions/);
  assert.match(dashboardSource, /attendance-type-action/);
  assert.match(dashboardSource, /onToggleEvent/);
  assert.match(dashboardSource, /getMemberAttendanceStatus\(member, event\.id\)/);
  assert.match(attendanceFollowupSource, /Imported from 2026 annual attendance CSV/);
  assert.match(actionsSource, /formData\.getAll\("titles"\)/);
  assert.match(actionsSource, /legacyTitle \? \[legacyTitle\] : \["주일 예배", "순모임"\]/);
  assert.match(actionsSource, /선택한 출석 이벤트가 이미 모두 있습니다/);
  assert.match(actionsSource, /export async function deleteAttendanceEvent/);
  assert.match(actionsSource, /rpc\("delete_attendance_session", { p_event_id: parsed.id }\)/);
  assert.doesNotMatch(actionsSource, /from\("attendance_events"\)\.delete/);
  assert.match(schemaSource, /record_audit_log\('attendance_event\.delete'/);
  assert.match(actionsSource, /선택한 날짜의 주일 예배와 순모임 출석 이벤트를 함께 삭제했습니다/);
  assert.match(actionsSource, /attendanceDeleteScope\(currentMember\.role\)/);
  assert.match(dashboardSource, /const deleteScope = attendanceDeleteScope\(user\.role\)/);
  assert.match(dashboardSource, /deleteScope !== "own" \? deleteButton :\s+sessionMenuOpen[\s\S]*?<StaffDeleteGate/);
  assert.match(dashboardSource, /eventPendingDelete/);
  assert.match(dashboardSource, /t\("atDeleteDay"\)/);
  assert.match(dashboardSource, /t\("atDeleteDayScope"\)/);
  assert.match(dashboardSource, /event\.preventDefault\(\);\s+if \(isSavingReason[\s\S]*?submitReason\(\(\) => reasonAction\(data\)\)/);
  assert.doesNotMatch(dashboardSource, /action=\{reasonAction\}/);
  assert.match(dashboardSource, /deleteEventAction/);
  assert.doesNotMatch(dashboardSource, /member\.groupName} · {member\.phone/);
});

test("community overview gives leaders a group attendance shortcut on mobile and desktop", () => {
  const overview = dashboardSource.slice(dashboardSource.indexOf("export function DashboardOverview"), dashboardSource.indexOf("const attendanceOverviewTitleOrder"));
  assert.match(appPageDataSource, /chooseAttendanceShortcutEvent/);
  assert.match(appPageDataSource, /hasPermission\(user\.role, "attendance:write"\)/);
  assert.match(overview, /if \(ownGroup && attendanceShortcutEvent\)/);
  assert.match(overview, /label: "communityReviewOwnGroup"/);
  assert.match(overview, /\{ownGroup\.name\} · \$\{attendanceShortcutEvent\.eventDate\}/);
  assert.doesNotMatch(overview, /\{attendanceShortcutEvent\.title\}/);
  assert.match(overview, /groupId=\$\{ownGroup\.id\}&mode=group#attendance-checklist/);
  assert.match(overview, /className="summary-row" href=\{href\} prefetch=\{false\}/);
  assert.match(globalCssSource, /\.summary-row/);
  assert.match(overview, /hasPermission\(user\.role, "new-family:read"\)/);
  assert.match(overview, /hasPermission\(user\.role, "roles:manage"\) \|\| user\.role === "leader"/);
});

test("attendance event setup supports batch creation and Sunday auto-create in Pacific time", () => {
  assert.match(dataSource, /timeZone: "America\/Los_Angeles"/);
  assert.match(dataSource, /autoCreateSundayWorship/);
  assert.match(dataSource, /getLosAngelesMostRecentSunday/);
  assert.match(dataSource, /const DEFAULT_ATTENDANCE_TITLES = \["주일 예배", "순모임"\] as const/);
  assert.match(dataSource, /supabase.rpc\("ensure_attendance_events"/);
  assert.match(appPageDataSource, /hasPermission\(currentMember\.role, "attendance:write"\)/);
  assert.match(appPageDataSource, /const ensureSunday = page === "attendance" && hasPermission\(currentMember\.role, "attendance:write"\) && currentMember\.role !== "assistant";/);
  assert.match(dataSource, /readDashboardEvents\(supabase, options\.ensureSunday\)/);
  assert.match(actionsSource, /titlesToCreate/);
  assert.match(actionsSource, /createAttendanceEvents\(supabase, parsed.eventDate, parsed.titles\)/);
  assert.match(actionsSource, /이미 있던 \$\{skippedCount\}개는 건너뛰었습니다/);
});

test("weekly Sunday attendance auto-create is backed by a protected Vercel Cron route", () => {
  assert.match(vercelConfigSource, /"path": "\/api\/cron\/ensure-sunday-attendance"/);
  assert.match(vercelConfigSource, /"schedule": "0 18 \* \* 0"/);
  assert.match(cronAttendanceRouteSource, /process\.env\.CRON_SECRET/);
  assert.match(cronAttendanceRouteSource, /authorization/);
  assert.match(cronAttendanceRouteSource, /createServiceRoleClient/);
  assert.match(cronAttendanceRouteSource, /targetDate: eventDate/);
  assert.match(supabaseEnvSource, /SUPABASE_SERVICE_ROLE_KEY/);
});

test("attendance stats can aggregate all events by group and event type", () => {
  assert.match(dashboardSource, /statsEventTypeFilter/);
  assert.match(dashboardSource, /statsRange/);
  assert.match(dashboardSource, /statsGroupId/);
  assert.match(dashboardSource, /<option value="all">\{t\("uiAllTime"\)\}<\/option>/);
  assert.match(dashboardSource, /inAttendanceRange\(event.eventDate, statsRange\)/);
  assert.match(dashboardSource, /inAttendanceRange\(row.eventDate, statsRange\)/);
  assert.match(dashboardSource, /buildAggregateAttendanceStat/);
  assert.match(dashboardSource, /t\("uiTrend"\)/);
  assert.match(dashboardSource, /t\("uiCompare"\)/);
  assert.match(dashboardSource, /aggregateGroupStats/);
});

test("group management uses active member choices and supports audited delete", () => {
  assert.match(dashboardSource, /groupLeaderOptions/);
  assert.match(dashboardSource, /!isMergedPlaceholderMember\(member\)/);
  assert.match(actionsSource, /export async function renameGroup/);
  assert.match(actionsSource, /action: "group\.rename"/);
  assert.match(actionsSource, /getAuthorizedCurrentMember\("groups:write"\)/);
  assert.match(dashboardSource, /renameGroup/);
  assert.match(dashboardSource, /t\("uiRenameGroup"\)/);
  assert.match(dashboardSource, /t\("uiRename"\)/);
  assert.match(actionsSource, /export async function deleteGroup/);
  assert.match(actionsSource, /action: "group.delete"/);
  assert.match(actionsSource, /assignLeaderToGroup/);
  assert.match(actionsSource, /group_id: groupId/);
  assert.match(dashboardSource, /groupPendingDelete/);
  assert.match(dashboardSource, /onSubmit=\{\(\) => \{\s*setLastDeletedGroupId\(groupPendingDelete.id\);\s*setGroupPendingDelete\(null\)/);
  assert.doesNotMatch(dashboardSource, /if \(deleteGroupState\.ok\)/);
  assert.match(dashboardSource, /setGroupPendingDelete\(null\)/);
  assert.match(dashboardSource, /t\("uiDeleteQuestion"\)/);
  assert.match(dashboardSource, /danger-text-button/);
  assert.match(dashboardSource, /groupMembersModal/);
  assert.match(dashboardSource, /GroupMembersModal/);
  assert.match(dashboardSource, /t\("uiViewDetails"\)/);
  assert.match(dashboardSource, /group-modal-admin-tools/);
  assert.match(dashboardSource, /setGroupMembersModal\(selectedGroup\)/);
  assert.doesNotMatch(dashboardSource, /<section className="group-grid"/);
  assert.doesNotMatch(dashboardSource, /group-card-overview/);
  assert.doesNotMatch(dashboardSource, /group-member-preview/);
  assert.doesNotMatch(dashboardSource, /group-card-stats/);
  assert.doesNotMatch(dashboardSource, /확인을 위해 순 이름을 입력/);
  assert.doesNotMatch(actionsSource, /const deleteGroupSchema[\s\S]{0,120}confirmName/);
  assert.match(memberDetailSource, /!isMergedPlaceholderMember\(item\)/);
});

test("group picker defaults to the viewer's visible group and keeps shared counts and details available", () => {
  assert.match(dashboardSource, /visibleGroups\.find\(\(group\) => group.id === selectedGroupId\)\s*\?\? \(user.role === "staff" && currentMember .*group.leaderMemberId === currentMember.id.*\s*\?\? visibleGroups\.find\(\(group\) => group.id === currentMember\?\.groupId\)\s*\?\? visibleGroups\[0\]/);
  assert.match(dashboardSource, /<GroupWorkspace\s+groups=\{visibleGroups\}\s+members=\{groupLeaderOptions\.filter\(member => !isStatsExcludedMember\(member\)\)\}/);
  assert.match(dashboardSource, /groupStats\?\.groups \?\? \[\][\s\S]*memberCounts\.set\(group.id, group.memberCount\)/);
  assert.match(dashboardSource, /groupDialog === "create" && canManageGroups/);
  assert.match(dashboardSource, /groupDialog === "unassigned" && !isMemberView/);
  assert.match(dashboardSource, /setGroupMembersModal\(selectedGroup\)/);
  assert.doesNotMatch(dashboardSource, /group-network-map|group-section-nav/);
});

test("permissions page separates personal access from manager search, role counts and account controls", () => {
  const page = readFileSync(new URL("../src/app/permissions/page.tsx", import.meta.url), "utf8");
  const center = readFileSync(new URL("../src/components/permission-center.tsx", import.meta.url), "utf8");
  assert.match(page, /manager \? supabase\.rpc\("get_unregistered_accounts"\)/);
  assert.match(page, /accounts=\{manager \? <PermissionAccounts/);
  assert.match(page, /manager \? readyData.globalStats.permissions.roleCounts : \[\]/);
  assert.match(page, /const targets = manager \? members\.filter/);
  assert.match(center, /type="search"/);
  assert.match(center, /manager && <PageView view="request-center">[\s\S]*?\{accounts\}/);
  assert.match(center, /"permission-metrics",\s*"permission-matrix",\s*"admin-checks"/);
  assert.match(center, /"link-requests"[\s\S]*?"deleted-account-restore"/);
  assert.match(center, /"role-management"/);
  assert.match(dashboardSource, /link-request-section/);
  assert.match(dashboardSource, /request-count-pill/);
  assert.match(dashboardSource, /request-empty-state/);
});

test("legacy manual account merge entrypoint is not exposed", () => {
  assert.doesNotMatch(actionsSource, /export async function mergeMemberAccount/);
  assert.doesNotMatch(dashboardSource, /Google 계정 프로필 병합/);
  assert.doesNotMatch(dashboardSource, /권한에서 프로필 병합/);
});

test("member roster can be exported to Google Sheets without internal fields", () => {
  assert.match(actionsSource, /exportMembersToGoogleSheet/);
  assert.match(actionsSource, /getAuthorizedCurrentMember\("members:write"\)/);
  assert.match(actionsSource, /members\.export_google_sheet/);
  assert.match(actionsSource, /internalCustomFieldKeys/);
  assert.match(actionsSource, /is_sensitive/);
  assert.match(actionsSource, /spreadsheetUrl: result\.spreadsheetUrl/);
  assert.match(dashboardSource, /showSheetLinkModal/);
  assert.match(dashboardSource, /t\("uiCheckSheet"\)/);
  assert.match(dashboardSource, /href=\{exportedSheetUrl\}/);
  assert.match(dashboardSource, /"memberExport"/);
  assert.match(googleSheetsSource, /GOOGLE_SERVICE_ACCOUNT_EMAIL/);
  assert.match(googleSheetsSource, /GOOGLE_PRIVATE_KEY/);
  assert.match(googleSheetsSource, /GOOGLE_SHEET_ID/);
  assert.match(googleSheetsSource, /spreadsheetUrl: `https:\/\/docs\.google\.com\/spreadsheets\/d\/\$\{spreadsheetId\}\/edit`/);
  assert.match(googleSheetsSource, /:clear/);
});

test("soonjang writes are limited to members in their led groups", () => {
  assert.match(actionsSource, /async function assertStaffCanManageMember/);
  assert.match(actionsSource, /currentMember\.role !== "staff"/);
  assert.match(actionsSource, /groups"\)\.select\("id"\)\.eq\("leader_member_id", memberId\)/);
  assert.match(actionsSource, /if \(currentMember\.groupId\) \{\s*ledGroupIds\.add\(currentMember\.groupId\);/);
  assert.match(actionsSource, /순장은 본인이 리드하는 순의 멤버만 변경할 수 있습니다/);
  assert.match(actionsSource, /assertStaffCanCreateMemberInGroup\(\{ supabase, currentMember, groupId: parsed\.groupId \}\)/);
  assert.match(actionsSource, /assertStaffCanManageMember\(\{ supabase, currentMember, targetMemberId: parsed\.id, nextGroupId \}\)/);
  assert.match(actionsSource, /assertCanManageAttendanceForMember\(\{ supabase, currentMember, targetMemberId: memberId \}\)/);
  assert.match(actionsSource, /assertCanManageAttendanceForMember\(\{ supabase, currentMember, targetMemberId: parsed\.memberId \}\)/);
  assert.match(memberVisibilitySource, /role === "owner" \|\| role === "admin" \|\| role === "leader"/);
  assert.doesNotMatch(memberVisibilitySource, /role === "owner" \|\| role === "admin" \|\| role === "leader" \|\| role === "staff"/);
});

test("assistant role can check attendance for own group but cannot edit members", () => {
  assert.match(assistantRoleSource, /current_member_role\(\) in \('owner', 'admin', 'leader', 'staff', 'assistant'\)/);
  assert.match(assistantRoleSource, /can_manage_attendance_events/);
  assert.match(assistantRoleSource, /current_member_role\(\) in \('owner', 'admin', 'leader', 'staff'\)/);
  assert.match(assistantRoleSource, /role in \('member', 'assistant'\)/);
  const center = readFileSync(new URL("../src/app/permissions/actions.ts", import.meta.url), "utf8");
  assert.match(center, /changeChoices\(actor.role,expectedRole\)/);
  assert.match(center, /hasPermission\(actor.role,"roles:manage"\)/);
  assert.match(actionsSource, /부순장은 본인 순의 출석만 체크할 수 있습니다/);
  assert.match(actionsSource, /permission === "attendance:create" \? hasPermission\(role,"attendance:write"\) && role !== "assistant"/);
  assert.match(actionsSource, /assertCanManageAttendanceForMember\(\{ supabase, currentMember, targetMemberId: memberId \}\)/);
  assert.match(actionsSource, /assertCanManageAttendanceForMember\(\{ supabase, currentMember, targetMemberId: parsed\.memberId \}\)/);
  assert.match(memberVisibilitySource, /role === "assistant"/);
  assert.doesNotMatch(rbacSource, /assistant: \[[^\]]*"members:write"/);
});

test("attendance page scopes soonjang and assistant checklist groups", () => {
  assert.match(dashboardSource, /const manageableAttendanceGroups =/);
  assert.match(dashboardSource, /user\.role === "staff"[\s\S]*group\.leaderMemberId === initialCurrentAttendanceMember\?\.id \|\| group\.id === initialCurrentAttendanceMember\?\.groupId/);
  assert.match(dashboardSource, /user\.role === "assistant"[\s\S]*group\.id === initialCurrentAttendanceMember\.groupId/);
  assert.match(dashboardSource, /const shouldScopeAttendanceGroups = !fullCheck && \(user\.role === "staff" \|\| user\.role === "assistant"/);
  assert.match(dashboardSource, /!shouldScopeAttendanceGroups \|\| Boolean\(member\.groupId && manageableAttendanceGroupIds\.has\(member\.groupId\)\)/);
  assert.match(dashboardSource, /shouldScopeAttendanceGroups \? \[\] : \[\{ id: "all", name: t\("atAll"\) \}\]/);
  assert.match(dashboardSource, /isWelcomeAttendanceOnly \|\| shouldScopeAttendanceGroups/);
});

test("ministry labels are displayed while administrator team assignments use a separate form", () => {
  const teamForm = readFileSync(new URL("../src/components/worship-team-assignment-form.tsx", import.meta.url), "utf8");
  const memberPage = readFileSync(new URL("../src/app/members/[id]/page.tsx", import.meta.url), "utf8");
  const assignmentAction = readFileSync(new URL("../src/app/worship/team-assignment-actions.ts", import.meta.url), "utf8");
  assert.match(dashboardSource, /MemberMinistryLabels/);
  assert.match(dashboardSource, /member-detail-ministry-summary/);
  assert.match(memberDetailSource, /getMemberMinistryValues\(member\.customFields\)/);
  assert.match(memberDetailSource, /MemberMinistrySummary/);
  assert.doesNotMatch(dashboardSource + memberDetailSource + actionsSource, /custom_ministries/);
  assert.match(actionsSource, /\["profile_avatar", "ministries", "ministry_1", "ministry_2", "test_account", "ministry_account"\]\.includes\(fieldKey\)/);
  assert.match(memberPage, /teamAssignmentPanel=\{hasPermission\(readyData\.user\.role, "roles:manage"\)/);
  assert.match(teamForm, /name="team" value=\{team\}/);
  assert.match(assignmentAction, /rpc\("set_worship_team_assignments"/);
  assert.match(globalCssSource, /\.ministry-label-chip input:checked \+ span/);
});

test("profile link request panel only appears for the current onboarding member", () => {
  assert.match(profilePageSource, /showLinkRequest={member\.status === "new"}/);
  assert.match(memberDetailSource, /request\.requesterMemberId === member\.id/);
  assert.match(memberDetailSource, /currentMemberLinkRequests\.find\(isActionableLinkRequest\)/);
});

test("attendance observability migration exposes summary views", () => {
  assert.match(attendanceObservabilitySource, /attendance_events_date_title_idx/);
  assert.match(attendanceObservabilitySource, /attendance_records_status_idx/);
  assert.match(attendanceObservabilitySource, /create or replace view attendance_event_group_summary/);
  assert.match(attendanceObservabilitySource, /create or replace view attendance_monthly_summary/);
  assert.match(attendanceObservabilitySource, /create or replace view attendance_member_yearly_summary/);
  assert.match(attendanceObservabilitySource, /with \(security_invoker = true\)/);
  assert.match(attendanceObservabilitySource, /attendance_rate/);
});

test("attendance import marker notes can be cleaned from the database", () => {
  assert.match(attendanceImportNotesCleanupSource, /update attendance_records/);
  assert.match(attendanceImportNotesCleanupSource, /set note = null/);
  assert.match(attendanceImportNotesCleanupSource, /Imported from 2026 annual attendance CSV/);
});

test("member English names are stored separately and displayed consistently", () => {
  assert.match(memberEnglishNamesSource, /'english_name', '영어 이름'/);
  assert.match(memberEnglishNamesSource, /regexp_match\(name/);
  assert.match(memberEnglishNamesSource, /jsonb_build_object\('english_name'/);
  assert.match(dataSource, /formatMemberDisplayName/);
  assert.match(actionsSource, /splitCompositeMemberName/);
  assert.match(dashboardSource, /name="englishName"/);
  assert.match(memberDetailSource, /name="englishName"/);
});

test("important links page is backed by audited role-gated data", () => {
  assert.match(schemaSource, /create table important_links/);
  assert.match(dataSource, /important_links_created_by_member_id_fkey/);
  assert.match(importantLinksSource, /https:\/\/www\.ccsnewave\.org\//);
  assert.match(importantLinksSource, /https:\/\/linktr\.ee\/ccsnewave/);
  assert.match(importantLinksSource, /https:\/\/www\.youtube\.com\/@ccsnewave/);
  assert.match(importantLinksSource, /https:\/\/www\.instagram\.com\/ccsnewave\//);
  assert.match(importantLinksSource, /current_member_role\(\) in \('owner', 'admin', 'leader', 'staff'\)/);
  assert.match(importantLinksSource, /current_member_role\(\) in \('owner', 'admin'\)/);
  assert.match(dataSource, /export async function getImportantLinks/);
  assert.match(appPageDataSource, /importantLinks/);
  assert.match(dashboardSource, /export function LinksPageContent/);
  assert.match(dashboardSource, /createImportantLink/);
  assert.match(dashboardSource, /deleteImportantLink/);
  assert.match(actionsSource, /important_link\.create/);
  assert.match(actionsSource, /important_link\.delete/);
  assert.match(navigationSource, /href: "\/links"/);
  assert.match(globalCssSource, /link-grid/);
});

test("member status messages are short self-managed dashboard updates", () => {
  assert.match(schemaSource, /create table member_status_messages/);
  assert.match(memberStatusMessagesSource, /char_length\(message\) <= 80/);
  assert.match(memberStatusMessagesSource, /member_id = current_member_id\(\)/);
  assert.match(dataSource, /export async function getMemberStatusMessages/);
  assert.match(dataSource, /member_status_messages/);
  assert.match(appPageDataSource, /memberStatusMessages/);
  assert.match(appPageDataSource, /getMemberStatusMessages\(supabase\)/);
  assert.match(appPageDataSource, /getMyMemberStatusMessage\(supabase, currentMember\.id\)/);
  assert.match(actionsSource, /export async function updateMyStatusMessage/);
  assert.match(actionsSource, /max\(80/);
  assert.doesNotMatch(dashboardSource, /view="member-status-board"|id: "member-status-board"|<MemberStatusBoard/);
  assert.match(appPageDataSource, /mode !== "operations" && page === "dashboard" \? getMemberStatusMessages/);
  assert.match(homePageSource, /<CommunityHome[\s\S]*?notes=\{data\.memberStatusMessages\}/);
  const memberHome = readFileSync(new URL("../src/components/community-home.tsx", import.meta.url), "utf8");
  assert.match(memberHome, /<MemberStatusBoard messages=\{notes\} recent readOnly/);
  assert.doesNotMatch(memberHome, /DashboardOverview|dashboardMetrics/);
  assert.match(memberDetailSource, /MemberStatusComposer/);
  assert.doesNotMatch(appGateSource, /data\.user\.role === "member"/);
  assert.match(memberStatusComposerSource, /quickStatusMessages/);
  assert.match(memberStatusComposerSource, /textarea/);
  assert.match(memberStatusComposerSource, /t\("profileClear"\)/);
  assert.match(globalCssSource, /member-status-board/);
  assert.match(globalCssSource, /status-composer-panel/);
  assert.match(globalCssSource, /status-quick-list/);
  assert.match(globalCssSource, /status-input-shell/);
});

test("member role can self-serve profile groups and attendance without admin controls", () => {
  assert.match(actionsSource, /getAuthorizedCurrentMember\("members:read"\)/);
  assert.match(actionsSource, /isOwnProfileUpdate/);
  assert.match(actionsSource, /본인 프로필만 수정할 수 있습니다/);
  assert.match(actionsSource, /nextGroupId = canManageMembers \? parsed\.groupId : \(beforeData\.group_id as string \| null\)/);
  assert.match(actionsSource, /nextStatus = canManageMembers \? parsed\.status : \(beforeData\.status as "active" \| "new" \| "care" \| "inactive"\)/);
  assert.match(actionsSource, /role: formData\.has\("role"\) \? formData\.get\("role"\) : beforeData\.role/);
  assert.match(actionsSource, /groupId: formData\.has\("groupId"\) \? formData\.get\("groupId"\) : beforeData\.group_id/);
  assert.match(actionsSource, /본인 추가 정보만 수정할 수 있습니다/);
  assert.match(memberDetailSource, /canEditProfile/);
  assert.match(memberDetailSource, /disabled=\{!canEditProfile\}/);
  assert.match(memberDetailSource, /<input name="groupId" type="hidden"/);
  assert.match(memberDetailSource, /<input name="role" type="hidden"/);
  assert.match(memberDetailSource, /<input name="status" type="hidden"/);
  assert.match(dashboardSource, /!canManageSelectedMemberRole \? <input name="role" type="hidden" value=\{selectedMember\.role\}/);
  assert.match(dashboardSource, /const isMemberView = user\.role === "member"/);
  assert.match(dashboardSource, /visibleGroups/);
  assert.match(dashboardSource, /user\.role !== "member" \|\| member\.id === currentAttendanceMember\?\.id/);
  assert.match(schemaSource, /current_member_group_id/);
  assert.match(schemaSource, /users can update their own member profile/);
  assert.match(schemaSource, /role = 'member'::member_role/);
  assert.match(schemaSource, /group_id is not distinct from current_member_group_id\(\)/);
});

test("new member creation defaults to member role for non-role managers", () => {
  assert.match(actionsSource, /role: formData\.get\("role"\) \|\| "member"/);
  assert.match(dashboardSource, /<select name="role" defaultValue="member" disabled=\{!canManageRoles\}>/);
  assert.match(dashboardSource, /!canManageRoles \? <input name="role" type="hidden" value="member" \/> : null/);
});

test("admins can flag test accounts and shared stats exclude them", () => {
  assert.match(actionsSource, /if \(!canManageRoles\) return \{\};/);
  assert.match(actionsSource, /test_account: kind === "test"/);
  assert.match(actionsSource, /ministry_account: kind === "ministry"/);
  assert.match(dashboardSource, /<AccountKindField fields=\{selectedMember.customFields\}/);
  assert.match(dashboardSource, /t\("uiApproveTest"\)/);
  assert.match(memberDetailSource, /<AccountKindField fields=\{member.customFields\}/);
  assert.match(dashboardSource, /!isStatsExcludedMember\(member\)/);
  assert.match(appPageDataSource, /!isStatsExcludedMember\(member\)/);
});

test("admin feedback inbox lets users message admins and admins update status", () => {
  assert.match(schemaSource, /create table admin_feedback_messages/);
  assert.match(adminFeedbackMessagesSource, /users can create own feedback messages/);
  assert.match(adminFeedbackMessagesSource, /owners and admins can update feedback messages/);
  assert.match(dataSource, /export async function getAdminFeedbackMessages/);
  assert.match(appPageDataSource, /adminFeedbackMessages/);
  assert.match(actionsSource, /export async function createAdminFeedbackMessage/);
  assert.match(actionsSource, /export async function updateAdminFeedbackMessage/);
  assert.match(feedbackWorkspaceSource, /export function FeedbackPageContent/);
  assert.match(feedbackWorkspaceSource, /hasPermission\(user.role, "roles:manage"\)/);
  assert.match(feedbackWorkspaceSource, /canReview\s*\? <FeedbackReview/);
  assert.match(feedbackWorkspaceSource, /createAction = createAdminFeedbackMessage/);
  assert.match(feedbackWorkspaceSource, /updateAction = updateAdminFeedbackMessage/);
  assert.match(appGateSource, /LocalizedText id="uiFeedbackInbox"/);
  assert.match(feedbackPageSource, /FeedbackPageContent/);
  assert.match(navigationSource, /href: "\/feedback"/);
  assert.match(feedbackWorkspaceSource, /id="feedback-list"/);
});

test("new family applicants sync from Google Sheets into a role-gated roster", () => {
  assert.match(schemaSource, /create table new_family_applicants/);
  assert.match(schemaSource, /week_3/);
  assert.match(schemaSource, /expected_group text/);
  assert.match(newFamilyApplicantsSource, /current_member_role\(\) in \('owner', 'admin', 'welcome'\)/);
  assert.match(welcomeTeamNewFamilyPoliciesSource, /current_member_role\(\) in \('owner', 'admin', 'welcome'\)/);
  assert.match(newFamilyApplicantsSource, /source_key text not null unique/);
  assert.match(newFamilyApplicantsSource, /expected_group text/);
  assert.match(newFamilyExpectedGroupSource, /add column if not exists expected_group text/);
  assert.match(newFamilyStatusFlowSource, /where status = 'in_progress'/);
  assert.match(newFamilyStatusFlowSource, /week_1/);
  assert.match(newFamilyStatusFlowSource, /week_2/);
  assert.match(newFamilyStatusFlowSource, /week_3/);
  assert.match(dataSource, /export async function getNewFamilyApplicants/);
  assert.match(appPageDataSource, /"new-family"/);
  assert.match(appPageDataSource, /canReadNewFamily = hasPermission\(currentMember\.role, "new-family:read"\)/);
  assert.match(appPageDataSource, /showApplicants = page === "new-family" && canReadNewFamily/);
  assert.match(googleSheetsSource, /export async function readGoogleSheetValues/);
  assert.match(googleSheetsSource, /scannedSheetNames/);
  assert.match(googleSheetsSource, /values\.length > 1/);
  assert.match(newFamilySyncSource, /1T-DD9i7lBoFqK6qHXKSKeEgs-FOsq24c8dWzwLWFGrg/);
  assert.match(newFamilySyncSource, /normalizedKey\.includes\(alias\)/);
  assert.match(newFamilySyncSource, /function pickLikelyName/);
  assert.match(newFamilySyncSource, /등록 일자/);
  assert.match(newFamilySyncSource, /canonicalizeNewFamilyFields/);
  assert.doesNotMatch(newFamilySyncSource, /newFamilySheetColumnIndexes|pickCell/);
  assert.match(newFamilySyncSource, /source_key: `\$\{spreadsheetId\}:\$\{sheetName\}:\$\{sourceRowNumber\}`/);
  assert.match(dashboardSource, /function getNewFamilySubmittedDateLabel/);
  assert.match(dashboardSource, /newFamilyBirthdateKeys/);
  assert.match(dashboardSource, /newFamilyGenderKeys/);
  assert.match(dashboardSource, /selectedSubmittedDate \? <p className="meta">/);
  assert.match(dashboardSource, /방문 목적/);
  assert.match(dashboardSource, /방문 경위/);
  assert.match(dashboardSource, /지인 이름/);
  assert.match(dashboardSource, /사용 언어/);
  assert.match(dashboardSource, /newFamilyConsent/);
  assert.match(dashboardSource, /라이드 필요/);
  assert.doesNotMatch(dashboardSource, /Sheet \$\{applicant\.sourceRowNumber\}행/);
  assert.doesNotMatch(dashboardSource, /Sheet \$\{selectedApplicant\.sourceRowNumber\}행/);
  assert.match(actionsSource, /export async function syncNewFamilyApplicants/);
  assert.match(actionsSource, /getAuthorizedCurrentMember\("new-family:write"\)/);
  assert.match(actionsSource, /행을 읽었지만 등록 가능한 새가족 이름을 찾지 못했습니다/);
  assert.match(actionsSource, /export async function updateNewFamilyApplicant/);
  assert.match(actionsSource, /expectedGroup: formData\.get\("expectedGroup"\)/);
  assert.match(actionsSource, /expected_group: parsed\.expectedGroup/);
  assert.match(actionsSource, /week_3/);
  assert.match(actionsSource, /export async function convertNewFamilyApplicantToMember/);
  assert.match(actionsSource, /rpc\("convert_new_family_applicant"/);
  assert.match(schemaSource, /record_audit_log\('new_family\.convert_to_member'/);
  assert.match(actionsSource, /pickNewFamilySourceValue/);
  assert.match(actionsSource, /new_family_assignee/);
  assert.match(actionsSource, /new_family_completion_due_date/);
  assert.match(actionsSource, /new_family_first_visit_date/);
  assert.match(actionsSource, /new_family_visit_purpose/);
  assert.match(actionsSource, /new_family_ride_needed/);
  assert.match(newFamilyCronSource, /CRON_SECRET/);
  assert.match(newFamilyCronSource, /createAdminClient/);
  assert.match(vercelConfigSource, /\/api\/cron\/sync-new-family/);
  assert.match(newFamilyPageSource, /NewFamilyPageContent/);
  assert.match(dashboardSource, /export function NewFamilyPageContent/);
  assert.match(dashboardSource, /hasPermission\(user\.role, "new-family:read"\)/);
  assert.match(dashboardSource, /hasPermission\(user\.role, "new-family:write"\)/);
  assert.match(dashboardSource, /new-family-metrics/);
  assert.match(dashboardSource, /newFamilyStatusOrder/);
  assert.match(dashboardSource, /수료예정/);
  assert.match(dashboardSource, /sortBy/);
  assert.match(dashboardSource, /NewFamilyBreakdownCard/);
  assert.match(dashboardSource, /normalizeNewFamilyBaptismLabel/);
  assert.match(dashboardSource, /formatNewFamilyBreakdownLabel/);
  assert.doesNotMatch(dashboardSource, /new-family-breakdown-feature/);
  assert.match(dashboardSource, /new-family-breakdown-bar/);
  assert.match(dashboardSource, /getNewFamilySourceValue/);
  assert.match(dashboardSource, /getNewFamilyExpectedGroup/);
  assert.match(dashboardSource, /applicant\.expectedGroup\.trim\(\) \|\| applicant\.groupInterest\.trim\(\)/);
  assert.match(dashboardSource, /name="expectedGroup"/);
  assert.match(dashboardSource, /시트 값 사용/);
  assert.match(dashboardSource, /예정 순/);
  assert.match(dashboardSource, /new-family-roster-layout/);
  assert.match(dashboardSource, /new-family-table/);
  assert.doesNotMatch(dashboardSource, /new-family-quick-summary/);
  assert.match(dashboardSource, /newFamilyEmpty/);
  const roster = dashboardSource.split('className="new-family-roster-layout"')[1].split('</PageView>')[0];
  assert.doesNotMatch(roster, /applicant\.email|이메일/);
  assert.match(roster, /pageApplicants\.map/);
  assert.match(roster, /new-family-mobile-meta/);
  assert.doesNotMatch(roster, /newFamily(?:Missing|Unassigned|DateMissing)/);
  const applicantDetails = dashboardSource.split("function NewFamilyApplicantDetails")[1].split("export function NewFamilyPageContent")[0];
  assert.match(applicantDetails, /fields\.filter\(\(\[, value\]\) => value\.trim\(\)\)/);
  assert.match(applicantDetails, /\["newFamilyPhone", applicant\.phone\]/);
  assert.match(globalCssSource, /\.new-family-table \.new-family-desktop-cell\s*\{\s*display: none/);
  assert.match(dashboardSource, /멤버로 등록/);
  assert.match(dashboardSource, /수료\/등록은 멤버 로스터 등록으로 완료됩니다/);
  assert.doesNotMatch(dashboardSource, /데이터 출처/);
  assert.match(navigationSource, /href: "\/new-family"/);
  assert.match(globalCssSource, /new-family-stage-panel/);
  assert.match(globalCssSource, /new-family-insights/);
  assert.match(globalCssSource, /new-family-breakdown-card/);
  assert.match(globalCssSource, /new-family-status\.completed/);
  assert.match(globalCssSource, /new-family-status\.week_3/);
  assert.match(globalCssSource, /data-theme="dark"\] \.new-family-status\.completed/);
  assert.match(globalCssSource, /new-family-management-modal/);
  assert.match(globalCssSource, /new-family-conversion-form/);
  assert.match(globalCssSource, /new-family-side-form label/);
  assert.match(feedbackWorkspaceSource, /management-form/);
});
