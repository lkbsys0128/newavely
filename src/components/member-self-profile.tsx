"use client";

import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { CalendarCheck, ChevronDown, ChevronRight, IdCard, Pencil, ShieldCheck } from "lucide-react";
import { updateMember, updateMemberCustomFields, type ActionState } from "@/app/actions";
import type { Member } from "@/lib/types";
import { useLanguage } from "./language-provider";
import { ProfileAvatarEditor } from "./member-avatar";
import { MemberStatusComposer } from "./member-status-composer";
import { PageView, PageViews } from "./page-views";

function ProfileFields({ children, save, summary }: {
  children: ReactNode;
  save: typeof updateMember;
  summary?: ReactNode;
}) {
  const { t } = useLanguage();
  const [editing, setEditing] = useState(false);
  const [result, setResult] = useState<ActionState>();
  const [pending, startTransition] = useTransition();

  function toggle() {
    setResult(undefined);
    setEditing(!editing);
  }

  return <>
    {summary ? <div className="self-profile-heading">
      <h2>{t("viewBasicInfo")}</h2>
      {!editing && <button type="button" aria-label={t("profileEditInfo")} title={t("profileEditInfo")} onClick={toggle}>
        <Pencil size={18} aria-hidden="true" />
      </button>}
    </div> : <button className="self-profile-more" type="button" disabled={pending} aria-expanded={editing} onClick={toggle}>
      {t("viewAdditionalInfo")}<ChevronDown size={18} aria-hidden="true" />
    </button>}
    {editing ? (
      <form className="management-form" onSubmit={event => {
        event.preventDefault();
        if (pending) return;
        const values = new FormData(event.currentTarget);
        setResult(undefined);
        startTransition(async () => {
          const next = await save({ ok: false, message: "" }, values);
          setResult(next);
          if (next.ok) setEditing(false);
        });
      }}>
        <fieldset className="editable-form-fields" disabled={pending}>{children}</fieldset>
        <div className="form-actions full-width">
          <button type="button" className="secondary-button" disabled={pending} onClick={toggle}>{t("profileAvatarCancel")}</button>
          <button type="submit" className="primary-button" disabled={pending}>{t(pending ? "profileAvatarSaving" : "profileAvatarSave")}</button>
        </div>
      </form>
    ) : summary}
    {result?.message && <p role="status" className={result.ok ? "action-message success" : "action-message error"}>{result.message}</p>}
  </>;
}

export function MemberSelfProfile({ member, loginEmail, canManageRecord, personalAttendanceEnabled, ministries, message, withdrawalPanel, additionalFields, children }: {
  member: Member;
  loginEmail: string;
  canManageRecord: boolean;
  personalAttendanceEnabled?: boolean;
  ministries: string[];
  message: string;
  withdrawalPanel?: ReactNode;
  additionalFields: ReactNode;
  children: ReactNode;
}) {
  const { t, locale } = useLanguage();
  const details = [
    [t("profileKoreanName"), member.name],
    [t("profileEnglishName"), typeof member.customFields.english_name === "string" ? member.customFields.english_name : ""],
    [t("profileEmail"), member.email],
    [t("profilePhone"), member.phone],
    [t("profileAddress"), member.address],
    [t("profileBaptism"), member.baptismStatus],
    [t("profileNotes"), member.notes],
  ];
  return (
    <div className="editor-workspace profile-workspace self-profile" lang={locale} data-editor-active="true">
      <header className="self-profile-identity">
        <ProfileAvatarEditor value={member.customFields.profile_avatar} />
        <h1><MemberName id={member.id} name={member.displayName} /><TitleHelp /></h1>
        <p>{[member.groupName, ...ministries].filter(Boolean).join(" · ")}</p>
      </header>
      <PageViews defaultView="basic-info" views={[
        { id: "basic-info", label: "profile", aliases: ["custom-fields"] },
        { id: "today-message", label: "viewUpdates" },
        { id: "account-settings", label: "profileSettings" },
      ]}>
        <PageView view="basic-info">
          <section className="self-profile-info">
            <ProfileFields save={updateMember} summary={
              <dl className="self-profile-values">
                {details.map(([label, value]) => <div key={label}>
                  <dt>{label}</dt><dd>{value && (label === t("profileKoreanName") || label === t("profileEnglishName"))
                    ? <MemberName name={value} id={member.id} /> : value || <span>{t("profileEmpty")}</span>}</dd>
                </div>)}
              </dl>
            }>{children}</ProfileFields>
            {additionalFields && <ProfileFields save={updateMemberCustomFields}>
              <input name="id" type="hidden" value={member.id} />
              {additionalFields}
            </ProfileFields>}
            {personalAttendanceEnabled && (process.env.NEXT_PUBLIC_VERCEL_ENV === "preview" || process.env.NODE_ENV === "development") &&
              <Link href="/profile?room=garden" prefetch={false} className="self-profile-attendance">
                {locale === "ko" ? "마이룸 · 성경 선물" : "My room · Bible gifts"}<ChevronRight size={17} aria-hidden />
              </Link>}
            {personalAttendanceEnabled && <Link href="/space/attendance" className="self-profile-attendance" prefetch={false}><CalendarCheck size={18} aria-hidden />{t("uiProfileAttendance")}<ChevronRight size={17} aria-hidden /></Link>}
          </section>
        </PageView>
        <PageView view="today-message">
          <MemberStatusComposer initialMessage={message} />
        </PageView>
        <PageView view="account-settings">
          <section className="self-profile-account">
            <h2>{t("profileLogin")}</h2>
            <p>{loginEmail}</p>
            {canManageRecord && (
              <Link href={`/members/${member.id}`} prefetch={false}>
                <IdCard size={18} aria-hidden="true" />{t("profileRecordLink")}<ChevronRight size={17} aria-hidden="true" />
              </Link>
            )}
            <Link href="/privacy" prefetch={false}><ShieldCheck size={18} aria-hidden="true" />{t("privacyLink")}<ChevronRight size={17} aria-hidden="true" /></Link>
            {withdrawalPanel && <div className="self-profile-account-management" aria-label={t("uiAccountDanger")}>{withdrawalPanel}</div>}
          </section>
        </PageView>
      </PageViews>
    </div>
  );
}
