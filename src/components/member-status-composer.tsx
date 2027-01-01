"use client";

import { actionNotice } from "@/lib/interface-messages";


import { useActionState, useState } from "react";
import { updateMyStatusMessage, type ActionState } from "@/app/actions";
import { useLanguage } from "./language-provider";
import { EditableForm } from "./editable-form";

const initialActionState: ActionState = { ok: false, message: "" };
const statusMessageLimit = 80;
const quickStatusMessages = ["profileQuickPrayer", "profileQuickThanks", "profileQuickBusy", "profileQuickShare"] as const;

export function MemberStatusComposer({ initialMessage = "" }: { initialMessage?: string }) {
  const { t, locale } = useLanguage();
  const [state, action, isPending] = useActionState(updateMyStatusMessage, initialActionState);
  const [message, setMessage] = useState(initialMessage);
  const remaining = statusMessageLimit - message.length;
  const helperText = t(remaining < 0 ? "profileOverLimit" : "profileRemaining")
    .replace("{count}", String(Math.abs(remaining)));

  return (
    <section className="panel status-composer-panel" id="today-message" lang={locale}>
      <div className="status-composer-heading">
        <div>
          <p className="eyebrow">My note</p>
          <h2>{t("profileToday")}</h2>
          <p className="meta" lang={locale}>{t("memberNoteSharing")}</p>
        </div>
        <span className={remaining < 12 ? "status-counter urgent" : "status-counter"}>{helperText}</span>
      </div>
      <EditableForm action={action} initiallyEditing={!initialMessage} busy={isPending} className="status-composer-form">
        <div className="status-input-shell">
          <textarea
            aria-label={t("profileToday")}
            maxLength={statusMessageLimit}
            name="message"
            onChange={(event) => setMessage(event.target.value)}
            placeholder={t("profileExample")}
            rows={3}
            value={message}
          />
          <div className="status-quick-list" aria-label={t("profileQuick")}>
            {quickStatusMessages.map((quickMessage) => (
              <button key={quickMessage} type="button" onClick={() => setMessage(t(quickMessage))}>
                {t(quickMessage)}
              </button>
            ))}
          </div>
        </div>
        <div className="status-composer-actions">
          <button className="secondary-button" type="button" onClick={() => setMessage("")} disabled={isPending || !message}>
            {t("profileClear")}
          </button>
          <button className="primary-button" type="submit" disabled={isPending || remaining < 0}>
            {t(isPending ? "profileAvatarSaving" : "profileAvatarSave")}
          </button>
        </div>
      </EditableForm>
      {state.message ? (
        <p className={`action-message ${state.ok ? "success" : "error"}`} role="status">
          {actionNotice(state.message, t)}
        </p>
      ) : null}
    </section>
  );
}
