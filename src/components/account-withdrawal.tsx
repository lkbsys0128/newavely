"use client";

import { MemberName } from "@/components/member-name";
import Link from "next/link";
import { useActionState } from "react";
import { submitAccountWithdrawal, type WithdrawalActionState } from "@/app/profile/withdrawal-actions";
import type { WithdrawalQueueItem, WithdrawalRequest } from "@/lib/account-withdrawal";
import { useLanguage } from "@/components/language-provider";

const initialState: WithdrawalActionState = {};

export function AccountWithdrawalPanel({ request, unavailable }: {
  request: WithdrawalRequest | null;
  unavailable: boolean;
}) {
  const { locale, t } = useLanguage();
  const [state, action, submitting] = useActionState(submitAccountWithdrawal, initialState);
  const pending = request?.status === "pending";

  return (
    <section className="panel form-panel" lang={locale}>
      <details>
        <summary>{t("withdrawalTitle")}</summary>
        <p className="meta">{t("withdrawalHelp")}</p>
        <Link href="/privacy" prefetch={false}>{t("withdrawalPrivacy")}</Link>
        {unavailable ? <p role="status">{t("withdrawalUnavailable")}</p> : (
          <form action={action} className="management-form">
            <input type="hidden" name="operation" value={pending ? "cancel" : "request"} />
            {pending && <input type="hidden" name="requestId" value={request.id} />}
            {pending && <p role="status" className="meta">{t("withdrawalPending")}</p>}
            {request?.status === "cancelled" && <p role="status" className="meta">{t("withdrawalCancelled")}</p>}
            {request?.status === "declined" && <p role="status" className="meta">{t("withdrawalDeclined")}</p>}
            {state.error && <p role="alert" className="action-message error">{t(state.error)}</p>}
            <div className="form-actions full-width">
              <button className={pending ? "secondary-button" : "primary-button"} type="submit" disabled={submitting}>
                {t(submitting ? "withdrawalBusy" : pending ? "withdrawalCancel" : "withdrawalRequest")}
              </button>
            </div>
          </form>
        )}
      </details>
    </section>
  );
}

function WithdrawalReviewRow({ request }: { request: WithdrawalQueueItem }) {
  const { locale, t } = useLanguage();
  const [state, action, submitting] = useActionState(submitAccountWithdrawal, initialState);
  const date = new Date(request.created_at);
  const submittedAt = date.toLocaleDateString(locale === "ko" ? "ko-KR" : "en-US", {
    timeZone: "America/Los_Angeles",
  });

  return (
    <article className="care-item">
      <div className="person-block">
        <strong><MemberName name={request.name} /></strong>
        <time className="meta" dateTime={request.created_at}>{submittedAt}</time>
      </div>
      <form action={action} onSubmit={(event) => {
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        if (submitter instanceof HTMLButtonElement && submitter.value === "approve"
          && !window.confirm(t("withdrawalConfirm").replace("{name}", request.name))) event.preventDefault();
      }}>
        <input type="hidden" name="requestId" value={request.id} />
        <div className="form-actions">
          <button className="secondary-button" type="submit" name="operation" value="decline" disabled={submitting}>
            {t("withdrawalDecline")}
          </button>
          <button className="primary-button" type="submit" name="operation" value="approve" disabled={submitting}>
            {t("withdrawalApprove")}
          </button>
        </div>
        {state.error && <p role="alert" className="action-message error">{t(state.error)}</p>}
        {submitting && <p role="status" className="meta">{t("withdrawalBusy")}</p>}
      </form>
    </article>
  );
}

export function WithdrawalReviewQueue({ requests, unavailable }: { requests: WithdrawalQueueItem[]; unavailable: boolean }) {
  const { locale, t } = useLanguage();
  return (
    <section className="panel form-panel" lang={locale}>
      <h2>{t("withdrawalQueue")}</h2>
      {unavailable ? <p role="status">{t("withdrawalUnavailable")}</p> : (
        requests.length ? <div className="care-list">
          {requests.map(request => <WithdrawalReviewRow key={request.id} request={request} />)}
        </div> : <p className="meta">{t("withdrawalEmpty")}</p>
      )}
    </section>
  );
}
