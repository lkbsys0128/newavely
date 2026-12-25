"use client";

import { HealthInputHint } from "@/components/health-input-hint";

import Link from "next/link";
import { useActionState, useId, useState } from "react";
import { CircleAlert, Clock, Send } from "lucide-react";
import { createMemberLinkRequest, type ActionState } from "@/app/actions";
import { useLanguage } from "@/components/language-provider";
import { isActionableLinkRequest } from "@/lib/member-link-requests";
import type { AppUser } from "@/lib/app-page-data";
import type { MemberLinkRequest } from "@/lib/types";

const initialActionState: ActionState = { ok: false, message: "" };

export function OnboardingPanel({ user, memberLinkRequests }: {
  user: AppUser;
  memberLinkRequests: MemberLinkRequest[];
}) {
  const { locale, t } = useLanguage();
  const noteId = useId();
  const [note, setNote] = useState("");
  const [state, action, isSubmitting] = useActionState(createMemberLinkRequest, initialActionState);
  const pendingRequest = memberLinkRequests.find(isActionableLinkRequest);
  const rejectedRequest = memberLinkRequests.find((request) => request.status === "rejected");
  const awaitingApproval = Boolean(pendingRequest || state.ok);

  return (
    <main className="main-content" lang={locale}>
      <section className="panel onboarding-panel" aria-labelledby="onboarding-title">
        <header className="onboarding-hero">
          <div className="onboarding-hero-copy">
            <h1 id="onboarding-title">{t("registrationLinkTitle")}</h1>
            <p className="meta">{user.name}{user.email ? ` · ${user.email}` : ""}</p>
          </div>
        </header>

        {awaitingApproval ? (
          <div className="onboarding-status" role="status">
            <Clock size={20} aria-hidden="true" />
            <div>
              <h2>{t("registrationPendingTitle")}</h2>
              <p>{t("registrationPendingDescription")}</p>
              {pendingRequest?.targetMemberId && pendingRequest.targetName ? (
                <p className="meta">{t("registrationRequestedProfile")} · {pendingRequest.targetName}</p>
              ) : null}
            </div>
          </div>
        ) : rejectedRequest ? (
          <div className="onboarding-status rejected-state">
            <CircleAlert size={20} aria-hidden="true" />
            <div>
              <h2>{t("registrationRejectedTitle")}</h2>
              <p>{t("registrationRejectedDescription")}</p>
              {rejectedRequest.resolvedAt ? (
                <time className="meta" dateTime={rejectedRequest.resolvedAt}>
                  {new Date(rejectedRequest.resolvedAt).toLocaleString(locale === "ko" ? "ko-KR" : "en-US")}
                </time>
              ) : null}
            </div>
          </div>
        ) : (
          <form action={action} className="management-form onboarding-request-admin" aria-busy={isSubmitting}>
            <p id={`${noteId}-instructions`}>{t("registrationNoteInstructions")}</p>
            <label htmlFor={noteId}>{t("registrationNoteLabel")}</label>
            <textarea
              id={noteId}
              name="note"
              rows={3}
              maxLength={2000}
              required
              value={note}
              onChange={(event) => setNote(event.target.value)}
              aria-describedby={`${noteId}-instructions ${noteId}-examples ${noteId}-privacy`}
            />
            <p id={`${noteId}-examples`} className="meta">{t("registrationNoteExamples")}</p>
            <HealthInputHint id={`${noteId}-privacy`} />
            <Link href="/privacy" prefetch={false} className="home-privacy-link">{t("privacyLink")}</Link>
            {state.message ? <p className="action-message error" role="alert">
              {locale === "ko" ? state.message : t("registrationRequestError")}
            </p> : null}
            <button className="primary-button" type="submit" disabled={isSubmitting || !note.trim()}>
              <Send size={16} aria-hidden="true" />
              {t(isSubmitting ? "registrationSending" : "registrationSend")}
            </button>
          </form>
        )}
      </section>
    </main>
  );
}
