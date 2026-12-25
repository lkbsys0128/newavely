"use client";

import { HealthInputHint } from "@/components/health-input-hint";

import { useActionState, useId } from "react";
import { requestDeletedAuthUserRestore, type ActionState } from "@/app/actions";
import { useLanguage } from "@/components/language-provider";
import { dataLoadMessageKey, type DataLoadErrorCode } from "@/lib/data-load-errors";

const initialActionState: ActionState = { ok: false, message: "" };

export function ErrorPanel({ code, reference }: { code: DataLoadErrorCode; reference?: string }) {
  const { t, locale } = useLanguage();
  const noteHintId = useId();
  const allowRestoreRequest = code === "account_deleted";
  const isAccountAccessError = allowRestoreRequest || code === "account_inactive";
  const [restoreRequestState, restoreRequestAction, isRequestingRestore] = useActionState(
    requestDeletedAuthUserRestore,
    initialActionState,
  );

  return (
    <main className="main-content" lang={locale}>
      <section className="panel">
        <div className="panel-heading">
          <div>
            <p className="eyebrow">{t("dataLoadEyebrow")}</p>
            <h1>{t(isAccountAccessError ? "dataLoadAccountTitle" : "dataLoadTitle")}</h1>
          </div>
        </div>
        <article className="care-item">
          <div className="person-block">
            <span role="alert">{t(dataLoadMessageKey(code))}</span>
            {reference ? <small>{t("dataLoadReference")} <code style={{ overflowWrap: "anywhere" }}>{reference}</code></small> : null}
          </div>
        </article>
        {allowRestoreRequest ? (
          <form action={restoreRequestAction} className="management-form compact-form">
            <label className="full-width">
              {t("restoreNote")}
              <textarea
                name="note"
                aria-describedby={noteHintId}
                placeholder={t("restorePlaceholder")}
                rows={3}
              />
            </label>
            <HealthInputHint id={noteHintId} className="full-width" />
            <div className="form-actions full-width">
              {restoreRequestState.message ? (
                <p className={`action-message ${restoreRequestState.ok ? "success" : "error"}`} role="status">
                  {t(restoreRequestState.ok ? "restoreSuccess" : "restoreFailed")}
                </p>
              ) : null}
              <button className="primary-button" type="submit" disabled={isRequestingRestore || restoreRequestState.ok}>
                {t(isRequestingRestore ? "restorePending" : "restoreSubmit")}
              </button>
            </div>
          </form>
        ) : null}
      </section>
    </main>
  );
}
