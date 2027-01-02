"use client";

import { useId } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { slideReviewLabels } from "@/lib/worship-progress";
import { stateLabels, states, type Update } from "@/lib/weekly-worship";
import css from "./worship.module.css";

export function WorshipTaskStatusForm({
  draft, day, busy, blocked, verified, slide, automatic, needsDateConfirmation, error,
  onChange, onVerify, onClose, onSave,
}: {
  draft: Update;
  day: string;
  busy: boolean;
  blocked: boolean;
  verified: boolean;
  slide: boolean;
  automatic: boolean;
  needsDateConfirmation: boolean;
  error?: MessageKey;
  onChange: (update: Update) => void;
  onVerify: (verified: boolean) => void;
  onClose: () => void;
  onSave: () => void;
}) {
  const { t } = useLanguage();
  const statusGroup = useId();
  const confirm = needsDateConfirmation && draft.state === "done" && !blocked;
  const saveDisabled = busy || (draft.state === "done" && blocked) || (confirm && !verified);

  return <form onSubmit={event => {
    event.preventDefault();
    if (!saveDisabled) onSave();
  }}>
    <fieldset disabled={busy}>
      <legend>{t(automatic ? "wwReady" : slide ? "wwSlideReviewStatus" : "wwStatus")}</legend>
      {!automatic && <div className={css.statusChoices}>
        {states.map(value => <label key={value} className={css.statusChoice}>
          <input type="radio" name={statusGroup} value={value} checked={draft.state === value}
            disabled={value === "done" && blocked} onChange={() => onChange({ ...draft, state: value })} />
          {t((slide ? slideReviewLabels : stateLabels)[value])}
        </label>)}
      </div>}
      {confirm && <label className={css.check}>
        <input required type="checkbox" checked={verified} onChange={event => onVerify(event.target.checked)} />
        {t("mcDate")} · <time dateTime={day}>{day}</time>
      </label>}
      <details className={css.handoff}>
        <summary>{t("wwHandoffFields")}</summary>
        <label>{t("wwAssignee")}<input maxLength={60} value={draft.assignee}
          onChange={event => onChange({ ...draft, assignee: event.target.value })} placeholder={t("wwName")} /></label>
        <label>{t("wwNote")}<textarea maxLength={500} value={draft.note} rows={3}
          onChange={event => onChange({ ...draft, note: event.target.value })} placeholder={t("wwMemoPrompt")} /></label>
      </details>
      {error && <p role="alert">{t(error)}</p>}
      <div className={css.actions}>
        <button type="button" className={css.closeTask} onClick={onClose}>{t("wwCancel")}</button>
        <button type="submit" className={css.save} disabled={saveDisabled}>{t(automatic ? "wwSave" : confirm ? "wwApprove" : "wwSaveStatus")}</button>
      </div>
    </fieldset>
  </form>;
}
