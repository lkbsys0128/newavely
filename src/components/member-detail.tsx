"use client";


import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { MemberSelfProfile } from "./member-self-profile";
import { useActionState, useState } from "react";
import { PageView, PageViews } from "@/components/page-views";
import { MemberParticipation } from "@/components/member-participation";
import { MemberLastAttendance } from "@/components/member-last-attendance";
import { PersonalAttendance } from "@/components/personal-attendance";
import { MemberAvatar, ProfileAvatarEditor } from "@/components/member-avatar";
import type { AttendanceEvent } from "@/lib/types";
import { DisclosurePanel } from "@/components/disclosure-panel";
import { EditableForm } from "@/components/editable-form";
import { useLanguage } from "@/components/language-provider";
import { Trash2 } from "lucide-react";
import { MemberStatusComposer } from "@/components/member-status-composer";
import { DeputyRoleControl } from "@/components/permission-center";
import {
  createCareFollowup,
  createCustomFieldDefinition,
  createMemberLinkRequest,
  deleteCustomFieldDefinition,
  updateCareFollowup,
  updateMember,
  updateMemberCustomFields,
  updateCustomFieldDefinition,
  type ActionState,
} from "@/app/actions";
import { hasPermission } from "@/lib/rbac";
import { canManageMemberDetail } from "@/lib/member-management";
import type { Role } from "@/lib/rbac";
import { isMergedPlaceholderMember } from "@/lib/member-filters";
import { isActionableLinkRequest } from "@/lib/member-link-requests";
import {
  appendCurrentOption,
  baptismStatusOptions,
  calculateKoreanAge,
  genderOptions,
  getMemberMinistryValues,
  jobOptions,
  ministryOptions,
  normalizeBaptismStatus,
  normalizeJobValue,
  normalizeMinistryValue,
} from "@/lib/member-field-options";
import type { AppUser } from "@/lib/app-page-data";
import type { CustomFieldDefinition, Group, Member, MemberLinkRequest, MemberStatusMessage } from "@/lib/types";

const initialActionState: ActionState = { ok: false, message: "" };
const communityLeaderRoleLabels = {
  clergy: "교역자",
  team_leader: "팀장",
  elder: "장로",
  deaconess: "권사",
} as const;

function getCommunityLeaderRole(member: Member) {
  const value = member.customFields.community_leader_role;
  return value === "clergy" || value === "team_leader" || value === "elder" || value === "deaconess" ? value : "";
}

export function MemberDetailPageContent({
  user,
  member,
  groups,
  members,
  customFieldDefinitions,
  memberLinkRequests = [],
  memberStatusMessages = [],
  eyebrow = "멤버 상세",
  personalProfile = false,
  personalAttendanceEnabled = false,
  backHref = "/members",
  backLabel = "목록",
  showLinkRequest = false,
  prayerHistory,
  withdrawalPanel,
  teamAssignmentPanel,
  attendanceEvents = [],
}: {
  user: AppUser;
  member: Member;
  groups: Group[];
  members: Member[];
  customFieldDefinitions: CustomFieldDefinition[];
  memberLinkRequests?: MemberLinkRequest[];
  memberStatusMessages?: MemberStatusMessage[];
  eyebrow?: string;
  personalProfile?: boolean;
  personalAttendanceEnabled?: boolean;
  backHref?: string | null;
  backLabel?: string;
  showLinkRequest?: boolean;
  prayerHistory?: React.ReactNode;
  withdrawalPanel?: React.ReactNode;
  teamAssignmentPanel?: React.ReactNode;
  attendanceEvents?: AttendanceEvent[];
}) {
  const { t, locale } = useLanguage();
  const currentMember = members.find((item) => item.authUserId === user.id);
  const canManageMembers = canManageMemberDetail({
    role: user.role,
    currentMember,
    target: member,
    groups,
  });
  const isOwnProfile = member.authUserId === user.id || Boolean(member.email && member.email === user.email);
  const canEditProfile = canManageMembers || isOwnProfile;
  const canManageDefinitions = hasPermission(user.role, "roles:manage");
  const canManageRoles = canManageMembers && hasPermission(user.role, "roles:manage");
  const assignableRoleEntries = getAssignableRoleEntries(user.role);
  const assignableMembers = members.filter((item) => item.status !== "inactive" && !isMergedPlaceholderMember(item));
  const additionalFieldDefinitions = customFieldDefinitions.filter(
    (field) => !["english_name", "ministries", "ministry_1", "ministry_2"].includes(field.key),
  );
  const selectedMinistries = getMemberMinistryValues(member.customFields);
  const currentMemberId =
    assignableMembers.find((item) => item.authUserId === user.id)?.id ??
    assignableMembers.find((item) => item.email === user.email)?.id ??
    "";
  const [profileState, profileAction, isSavingProfile] = useActionState(updateMember, initialActionState);
  const [customFieldsState, customFieldsAction, isSavingCustomFields] = useActionState(
    updateMemberCustomFields,
    initialActionState,
  );
  const [definitionState, definitionAction, isCreatingDefinition] = useActionState(
    createCustomFieldDefinition,
    initialActionState,
  );
  const [updateDefinitionState, updateDefinitionAction, isUpdatingDefinition] = useActionState(
    updateCustomFieldDefinition,
    initialActionState,
  );
  const [deleteDefinitionState, deleteDefinitionAction, isDeletingDefinition] = useActionState(
    deleteCustomFieldDefinition,
    initialActionState,
  );
  const [createFollowupState, createFollowupAction, isCreatingFollowup] = useActionState(
    createCareFollowup,
    initialActionState,
  );
  const [linkRequestState, linkRequestAction, isCreatingLinkRequest] = useActionState(
    createMemberLinkRequest,
    initialActionState,
  );
  const [updateFollowupState, updateFollowupAction, isUpdatingFollowup] = useActionState(
    updateCareFollowup,
    initialActionState,
  );
  const googleAccountName =
    typeof member.customFields.google_account_name === "string" ? member.customFields.google_account_name : "";
  const currentMemberLinkRequests = memberLinkRequests.filter((request) => request.requesterMemberId === member.id);
  const currentStatusMessage = memberStatusMessages.find((message) => message.memberId === member.id)?.message ?? "";
  const pendingLinkRequest = currentMemberLinkRequests.find(isActionableLinkRequest);
  const rejectedLinkRequest = currentMemberLinkRequests.find((request) => request.status === "rejected");
  const linkableMembers = assignableMembers.filter((item) => item.id !== member.id && !item.authUserId);

  const identityFields = (
    <>
      <input name="id" type="hidden" value={member.id} />
      <label>
        {t("profileKoreanName")}
        <input name="name" required defaultValue={member.name} disabled={!canEditProfile} />
      </label>
      <label>
        {t("profileEnglishName")}
        <input
          name="englishName"
          defaultValue={typeof member.customFields.english_name === "string" ? member.customFields.english_name : ""}
          disabled={!canEditProfile}
          placeholder="Daniel"
        />
      </label>
      <label>
        {t("profileEmail")}
        <input name="email" type="email" defaultValue={member.email} disabled={!canEditProfile} />
      </label>
      <label>
        {t("profilePhone")}
        <input name="phone" required defaultValue={member.phone} disabled={!canEditProfile} />
      </label>
    </>
  );
  const registrationFields = (
    <>
      <label>
        {t("profileBaptism")}
        <BaptismStatusSelect value={member.baptismStatus} disabled={!canEditProfile} />
      </label>
      <label className="full-width">
        {t("profileNotes")}
        <textarea name="notes" defaultValue={member.notes} disabled={!canEditProfile} />
      </label>
    </>
  );
  const extraFields = (
    <>
      {additionalFieldDefinitions.map((field) => (
        <label key={field.id} className={field.fieldType === "boolean" ? "checkbox-label" : undefined}>
          {field.label}
          {field.isSensitive ? <span className="field-note">{t("profileSensitive")}</span> : null}
          <CustomFieldInput
            field={field}
            value={member.customFields[field.key]}
            customFields={member.customFields}
            disabled={!canEditProfile}
          />
        </label>
      ))}
    </>
  );

  if (personalProfile && member.authUserId === user.id &&
      !showLinkRequest && (member.status === "active" || member.status === "care")) {
    return (
      <MemberSelfProfile key={member.id} member={member} loginEmail={user.email} canManageRecord={canManageMembers} personalAttendanceEnabled={personalAttendanceEnabled}
        ministries={selectedMinistries} message={currentStatusMessage} withdrawalPanel={withdrawalPanel}
        additionalFields={additionalFieldDefinitions.length ? extraFields : null}>
        {identityFields}
        <label>{t("profileAddress")}<input name="address" defaultValue={member.address} /></label>
        {registrationFields}
      </MemberSelfProfile>
    );
  }

  return (
    <div className={personalProfile ? "editor-workspace profile-workspace" : "editor-workspace"} data-editor-active={canEditProfile ? "true" : undefined}>
      <header className="topbar workspace-heading">
        <div className="topbar-title-group">
          {member.authUserId === user.id ? <ProfileAvatarEditor value={member.customFields.profile_avatar} /> : <MemberAvatar value={member.customFields.profile_avatar} size="large" />}
          <div>
            <p className="eyebrow">{personalProfile ? t("profile") : eyebrow}</p>
            <h1><MemberName id={member.id} name={member.displayName} /><TitleHelp /></h1>
            <p className="meta">
              {member.groupName || t("atUnassigned")} · {statusLabels[member.status]}
              {googleAccountName ? ` · Google 이름 ${googleAccountName}` : ""}
            </p>
            <MemberMinistrySummary ministries={selectedMinistries} />
            <MemberLastAttendance member={member} />
          </div>
        </div>
        {backHref ? <div className="topbar-actions">
          {currentMember && <DeputyRoleControl key={member.id}
            me={{ id: currentMember.id, role: user.role, name: user.name }} member={member} groups={groups}/>}
          <Link className="secondary-button" href={backHref}>
            {backLabel}
          </Link>
        </div> : null}
      </header>
      <PageViews defaultView={showLinkRequest ? "account-link" : "basic-info"} views={[
        { id: "basic-info", label: "viewBasicInfo" },
        ...(isOwnProfile ? [{ id: "today-message", label: "viewUpdates" as const }] : []),
        ...(showLinkRequest ? [{ id: "account-link", label: "viewLinkAccount" as const }] : []),
        { id: "custom-fields", label: "viewAdditionalInfo" },
        { id: "attendance-history", label: "viewAttendanceHistory" },
        { id: "care-followups", label: "viewCare" },
        ...(canManageDefinitions ? [{ id: "custom-field-definitions", label: "viewFields" as const }] : []),
        ...(withdrawalPanel ? [{ id: "account-settings", label: "withdrawalAccount" as const }] : []),
      ]}>

      {withdrawalPanel && <PageView view="account-settings">{withdrawalPanel}</PageView>}

      <PageView view="today-message">
      {isOwnProfile ? <MemberStatusComposer initialMessage={currentStatusMessage} /> : null}
      </PageView>

      <PageView view="account-link">
      {showLinkRequest ? (
        <section className="panel form-panel" id="account-link">
          <div className="panel-heading">
            <div>
              <h2>기존 교적 멤버와 연결</h2>
              <p className="meta">CSV로 이미 등록된 내 교적 정보가 있으면 관리자에게 연결을 요청하세요.</p>
            </div>
            <span>{pendingLinkRequest ? "승인 대기 중" : "첫 로그인 설정"}</span>
          </div>
          {pendingLinkRequest ? (
            <article className="detail-row">
              <div className="person-block">
                <strong>{pendingLinkRequest.targetMemberId ? <MemberName id={pendingLinkRequest.targetMemberId} name={pendingLinkRequest.targetName} /> : pendingLinkRequest.targetName}</strong>
                <span>관리자 승인 후 이 프로필로 교적 정보가 병합됩니다.</span>
              </div>
              <span className="status-pill">대기</span>
            </article>
          ) : rejectedLinkRequest ? (
            <article className="detail-row rejected-state">
              <div className="person-block">
                <strong>교적 연결 요청이 거절되었습니다</strong>
                <span>계정 연결이 필요하면 Newave 운영 관리자에게 직접 연락해주세요.</span>
              </div>
              <span className="status-pill">거절</span>
            </article>
          ) : (
            <form action={linkRequestAction} className="member-form account-link-form">
              <label>
                연결할 교적 멤버
                <select name="targetMemberId" disabled={linkableMembers.length === 0}>
                  {linkableMembers.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.displayName} · {candidate.groupName} · {candidate.email || "이메일 없음"}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                메모
                <input name="note" placeholder="예: 제가 이 멤버입니다" />
              </label>
              <div className="form-actions">
                <ActionMessage state={linkRequestState} />
                <button className="primary-button" type="submit" disabled={isCreatingLinkRequest || linkableMembers.length === 0}>
                  연결 요청
                </button>
              </div>
            </form>
          )}
        </section>
      ) : null}
      </PageView>

      <PageView view="basic-info">
        <section className="panel" id="basic-info">
          <div className="panel-heading">
            <h2>기본 정보</h2>
            <span>{canEditProfile ? "수정 가능" : "읽기 전용"}</span>
          </div>
          <EditableForm key={`profile-${member.id}`} canEdit={canEditProfile} busy={isSavingProfile} action={profileAction} className="management-form">
            {identityFields}
            <label>
              순
              <select name="groupId" defaultValue={member.groupId ?? ""} disabled={!canManageMembers}>
                <option value="">미배정</option>
                {groups.map((group) => (
                  <option key={group.id} value={group.id}>
                    {group.name}
                  </option>
                ))}
              </select>
              {!canManageMembers ? <input name="groupId" type="hidden" value={member.groupId ?? ""} /> : null}
            </label>
            <label>
              역할
              <select name="role" defaultValue={member.role} disabled={!canManageRoles}>
                {assignableRoleEntries.map(([role, label]) => (
                  <option key={role} value={role}>
                    {label}
                  </option>
                ))}
              </select>
              {!canManageRoles ? <input name="role" type="hidden" value={member.role} /> : null}
            </label>
            <label>
              상태
              <select name="status" defaultValue={member.status} disabled={!canManageMembers}>
                <option value="active">활동</option>
                <option value="new">새가족</option>
                <option value="care">돌봄 필요</option>
                <option value="inactive">비활성화</option>
              </select>
              {!canManageMembers ? <input name="status" type="hidden" value={member.status} /> : null}
            </label>
            {canManageRoles ? (
              <label className="toggle-field full-width">
                <input name="isTestAccount" type="checkbox" defaultChecked={member.customFields.test_account === true} />
                <input name="isTestAccount" type="hidden" value="off" />
                테스트 계정으로 표시하고 모든 통계에서 제외
              </label>
            ) : null}
            <label>
              주소
              <input name="address" defaultValue={member.address} disabled={!canEditProfile} />
            </label>
            <label>
              공동체 리더 구분
              <select name="communityLeaderRole" defaultValue={getCommunityLeaderRole(member)} disabled={!canManageMembers}>
                <option value="">해당 없음</option>
                {Object.entries(communityLeaderRoleLabels).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            {registrationFields}
            <div className="form-actions full-width">
              <ActionMessage state={profileState} />
              <button className="primary-button" type="submit" disabled={!canEditProfile || isSavingProfile}>
                저장
              </button>
            </div>
          </EditableForm>
        </section>
        <MemberParticipation member={member} canEdit={canManageMembers} />
      </PageView>

      <PageView view="custom-fields">
        <section className="panel" id="custom-fields">
          <div className="panel-heading">
            <h2>{locale === "ko" ? "사역팀 및 추가 정보" : "Ministry and additional info"}</h2>
            <span>사역팀 · {additionalFieldDefinitions.length}개 항목</span>
          </div>
          {teamAssignmentPanel}
          <EditableForm key={`fields-${member.id}`} canEdit={canEditProfile} busy={isSavingCustomFields} action={customFieldsAction} className="management-form">
            <input name="id" type="hidden" value={member.id} />
            {extraFields}
            {additionalFieldDefinitions.length === 0 ? (
              <article className="care-item full-width">
                <div className="person-block">
                  <strong>사역팀 외 추가 정보 항목이 없습니다</strong>
                  <span>필요하면 아래에서 항목을 만들 수 있습니다.</span>
                </div>
              </article>
            ) : null}
            <div className="form-actions full-width">
              <ActionMessage state={customFieldsState} />
              <button
                className="primary-button"
                type="submit"
                disabled={!canEditProfile || isSavingCustomFields}
              >
                추가 정보 저장
              </button>
            </div>
          </EditableForm>
        </section>
      </PageView>

      <PageView view="attendance-history">
      {prayerHistory}
      <PersonalAttendance member={member} events={attendanceEvents} />
      </PageView>

      <PageView view="care-followups">
      <section className="panel form-panel" id="care-followups">
        <div className="panel-heading">
          <h2>돌봄 팔로업</h2>
          <span>{member.careFollowups.length}건</span>
        </div>
        <div className="definition-list">
          {member.careFollowups.map((followup) => (
            <article className="definition-row" key={followup.id}>
              <EditableForm canEdit={canManageMembers} busy={isUpdatingFollowup} action={updateFollowupAction} className="management-form">
                <input name="id" type="hidden" value={followup.id} />
                <input name="memberId" type="hidden" value={member.id} />
                <label>
                  상태
                  <select name="status" defaultValue={followup.status} disabled={!canManageMembers}>
                    {Object.entries(careFollowupStatusLabels).map(([status, label]) => (
                      <option key={status} value={status}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  담당자
                  <select
                    name="assignedToMemberId"
                    defaultValue={followup.assignedToMemberId ?? ""}
                    disabled={!canManageMembers}
                  >
                    <option value="">미배정</option>
                    {assignableMembers.map((assignee) => (
                      <option key={assignee.id} value={assignee.id}>
                        {assignee.displayName}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="full-width">
                  메모
                  <textarea name="note" required defaultValue={followup.note} disabled={!canManageMembers} />
                </label>
                <div className="person-block">
                  <strong>{careFollowupStatusLabels[followup.status]}</strong>
                  <span>
                    담당 {followup.assignedToMemberId ? <MemberName id={followup.assignedToMemberId} name={followup.assignedToName} /> : followup.assignedToName} · {new Date(followup.createdAt).toLocaleString("ko-KR", { hour12: true })}
                    {followup.completedAt ? ` · 완료 ${new Date(followup.completedAt).toLocaleString("ko-KR", { hour12: true })}` : ""}
                  </span>
                </div>
                <div className="form-actions">
                  <ActionMessage state={updateFollowupState} />
                  <button className="secondary-button" type="submit" disabled={!canManageMembers || isUpdatingFollowup}>
                    저장
                  </button>
                </div>
              </EditableForm>
            </article>
          ))}
          {member.careFollowups.length === 0 ? (
            <article className="care-item">
              <div className="person-block">
                <strong>아직 팔로업 기록이 없습니다</strong>
                <span>출석, 사유, 돌봄 대화 후 필요한 액션을 기록해두세요.</span>
              </div>
            </article>
          ) : null}
        </div>
      </section>

      <DisclosurePanel title="새 팔로업 추가" meta={canManageMembers ? "담당자와 상태를 기록" : "읽기 전용"}>
        <form action={createFollowupAction} className="management-form">
          <input name="memberId" type="hidden" value={member.id} />
          <label>
            상태
            <select name="status" defaultValue="needed" disabled={!canManageMembers}>
              {Object.entries(careFollowupStatusLabels).map(([status, label]) => (
                <option key={status} value={status}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label>
            담당자
            <select name="assignedToMemberId" defaultValue={currentMemberId} disabled={!canManageMembers}>
              <option value="">미배정</option>
              {assignableMembers.map((assignee) => (
                <option key={assignee.id} value={assignee.id}>
                  {assignee.displayName}
                </option>
              ))}
            </select>
          </label>
          <label className="full-width">
            메모
            <textarea name="note" required disabled={!canManageMembers} />
          </label>
          <div className="form-actions full-width">
            <ActionMessage state={createFollowupState} />
            <button className="primary-button" type="submit" disabled={!canManageMembers || isCreatingFollowup}>
              팔로업 추가
            </button>
          </div>
        </form>
      </DisclosurePanel>
      </PageView>

      <PageView view="custom-field-definitions">
      {canManageDefinitions ? (
        <>
          <DisclosurePanel id="custom-field-definitions" title="정보 항목 관리" meta="항목 이름과 공개 범위 수정">
            <div className="definition-list">
              {customFieldDefinitions.map((field) => (
                <article className="definition-row" key={field.id}>
                  <EditableForm busy={isUpdatingDefinition || isDeletingDefinition} action={updateDefinitionAction} className="management-form"
                    menuActions={<button type="submit" form={`delete-field-${field.id}`} className="danger-text-button"><Trash2 size={17} aria-hidden="true" />{t("editDeleteLabel")}</button>}>
                    <input name="id" type="hidden" value={field.id} />
                    <input name="fieldType" type="hidden" value={field.fieldType} />
                    <label>
                      항목 이름
                      <input name="label" required defaultValue={field.label} />
                    </label>
                    <label className="toggle-field">
                      <input name="isSensitive" type="checkbox" defaultChecked={field.isSensitive} />
                      관리자만 볼 정보
                    </label>
                    <div className="form-actions full-width">
                      <ActionMessage state={updateDefinitionState} />
                      <button className="secondary-button" type="submit" disabled={isUpdatingDefinition}>
                        수정
                      </button>
                    </div>
                  </EditableForm>
                  <form id={`delete-field-${field.id}`} action={deleteDefinitionAction} className="single-action-form compact-action-form" onSubmit={event => { if (!window.confirm(t("editDeleteConfirm"))) event.preventDefault(); }}>
                    <input name="id" type="hidden" value={field.id} />
                    <ActionMessage state={deleteDefinitionState} />
                  </form>
                </article>
              ))}
              {customFieldDefinitions.length === 0 ? (
                <article className="care-item">
                  <div className="person-block">
                    <strong>아직 관리할 항목이 없습니다</strong>
                    <span>아래에서 새 정보 항목을 먼저 만들어주세요.</span>
                  </div>
                </article>
              ) : null}
            </div>
          </DisclosurePanel>

          <DisclosurePanel title="새 정보 항목 만들기" meta="모든 멤버 상세 페이지에 추가됩니다">
            <form action={definitionAction} className="member-form compact-form">
              <input name="fieldType" type="hidden" value="text" />
              <label>
                항목 이름
                <input name="label" required placeholder="비상 연락처" />
              </label>
              <label className="toggle-field">
                <input name="isSensitive" type="checkbox" />
                관리자만 볼 정보
              </label>
              <details className="advanced-field full-width">
                <summary>고급 설정</summary>
                <label>
                  식별 키
                  <input name="key" placeholder="비워두면 항목 이름으로 자동 생성" />
                </label>
              </details>
              <div className="form-actions full-width">
                <ActionMessage state={definitionState} />
                <button className="primary-button" type="submit" disabled={isCreatingDefinition}>
                항목 만들기
              </button>
            </div>
          </form>
          </DisclosurePanel>
        </>
      ) : null}
      </PageView>
      </PageViews>
    </div>
  );
}

function MemberMinistrySummary({ ministries }: { ministries: string[] }) {
  if (ministries.length === 0) {
    return null;
  }

  return (
    <div className="member-ministry-labels topbar-ministry-labels" aria-label="사역팀">
      {ministries.map((ministry) => (
        <span className="member-ministry-label" key={ministry}>
          {ministry}
        </span>
      ))}
    </div>
  );
}

function CustomFieldInput({
  field,
  value,
  customFields,
  disabled,
}: {
  field: CustomFieldDefinition;
  value: unknown;
  customFields: Record<string, unknown>;
  disabled: boolean;
}) {
  const name = `custom_${field.key}`;

  if (field.key === "age") {
    const calculatedAge = calculateKoreanAge(customFields.birthdate);
    return (
      <>
        <input name={name} type="hidden" value={calculatedAge} />
        <input type="text" value={calculatedAge ? `만 ${calculatedAge}세` : "생년월일 저장 후 자동 계산"} disabled />
      </>
    );
  }

  if (field.key === "gender") {
    return (
      <select name={name} defaultValue={typeof value === "string" ? value : ""} disabled={disabled}>
        <option value="">미입력</option>
        {genderOptions.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }

  if (field.key === "job") {
    return <JobFieldInput name={name} value={value} disabled={disabled} />;
  }

  if (field.key === "ministry_1" || field.key === "ministry_2") {
    const normalizedValue = normalizeMinistryValue(value);
    return (
      <select name={name} defaultValue={normalizedValue} disabled={disabled}>
        <option value="">미입력</option>
        {appendCurrentOption(ministryOptions, normalizedValue).map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
    );
  }

  if (field.fieldType === "boolean") {
    return (
      <>
        <input name={name} type="hidden" value="false" />
        <input name={name} type="checkbox" value="true" defaultChecked={Boolean(value)} disabled={disabled} />
      </>
    );
  }

  return (
    <input
      name={name}
      type={field.fieldType}
      defaultValue={typeof value === "string" || typeof value === "number" ? String(value) : ""}
      disabled={disabled}
    />
  );
}

function JobFieldInput({ name, value, disabled }: { name: string; value: unknown; disabled: boolean }) {
  const normalizedValue = normalizeJobValue(value);
  const initialChoice = normalizedValue
    ? jobOptions.includes(normalizedValue as (typeof jobOptions)[number])
      ? normalizedValue
      : "기타"
    : "";
  const [choice, setChoice] = useState(initialChoice);
  const [otherValue, setOtherValue] = useState(initialChoice === "기타" ? normalizedValue : "");
  const submittedValue = choice === "기타" ? otherValue : choice;

  return (
    <>
      <input name={name} type="hidden" value={submittedValue} />
      <select value={choice} onChange={(event) => setChoice(event.target.value)} disabled={disabled}>
        <option value="">미입력</option>
        {jobOptions.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
      </select>
      {choice === "기타" ? (
        <input
          value={otherValue}
          onChange={(event) => setOtherValue(event.target.value)}
          placeholder="직업 직접 입력"
          disabled={disabled}
        />
      ) : null}
    </>
  );
}

function BaptismStatusSelect({ value, disabled }: { value: unknown; disabled: boolean }) {
  const { t } = useLanguage();
  const normalizedValue = normalizeBaptismStatus(value);

  return (
    <select name="baptismStatus" defaultValue={normalizedValue} disabled={disabled}>
      <option value="">{t("profileEmpty")}</option>
      {appendCurrentOption(baptismStatusOptions, normalizedValue).map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

function ActionMessage({ state }: { state: ActionState }) {
  if (!state.message) return null;

  return (
    <p className={`action-message ${state.ok ? "success" : "error"}`} role="status">
      {state.message}
    </p>
  );
}

const statusLabels: Record<Member["status"], string> = {
  active: "활동",
  new: "새가족",
  care: "돌봄 필요",
  inactive: "비활성화",
};

const careFollowupStatusLabels = {
  needed: "필요",
  contacted: "연락 완료",
  prayer: "기도 요청",
  resolved: "해결",
};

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
  return (Object.entries(roleLabels) as Array<[Role, string]>).filter(([role]) => actorRole === "owner" || role !== "owner");
}
