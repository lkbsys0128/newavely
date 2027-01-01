"use client";

import { useEffect, useId, useRef } from "react";
import { Check, Circle, Clock3, X } from "lucide-react";
import type { MessageKey } from "@/lib/i18n";
import { milestonePercentage, type AiProgressState } from "@/lib/ai-generation-progress";
import { useLanguage } from "./language-provider";
import styles from "./ai-generation-progress.module.css";

const outcomes = {
  complete: ["aiProgressComplete", "aiProgressReview"],
  failed: ["aiProgressFailed", "aiProgressCheckInputs"],
  cancelled: ["aiProgressCancelled", "aiProgressNoNext"],
  needsInput: ["aiProgressNeedsInput", "aiProgressCheckInputs"],
  uncertain: ["aiProgressUncertain", "aiProgressCheckRequest"],
} as const;

export function AiGenerationProgress({ task, steps, step, state, message, autoOpen = true, cancel, cancelLabel = "sermonCancel", cancelDisabled, retry }: {
  task: MessageKey;
  steps: readonly MessageKey[];
  step?: number;
  state: AiProgressState;
  message?: string;
  autoOpen?: boolean;
  cancel?: () => void;
  cancelLabel?: MessageKey;
  cancelDisabled?: boolean;
  retry?: () => void;
}) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const progress = milestonePercentage(step, steps.length, state);
  const [current, next] = state === "active"
    ? [step === undefined ? "uiChecking" : steps[step] ?? "uiChecking", step === undefined ? "aiProgressNoNext" : steps[step + 1] ?? "aiProgressComplete"] as const
    : outcomes[state];

  useEffect(() => {
    const panel = dialog.current;
    if (autoOpen && panel && !panel.open) panel.showModal();
    return () => panel?.close();
  }, [autoOpen]);

  const close = () => dialog.current?.close();
  return (
    <div className={styles.status} lang={locale}>
      <button type="button" className="secondary-button" aria-haspopup="dialog" onClick={() => dialog.current?.showModal()}>
        <Clock3 size={16} aria-hidden />{t("aiProgressOpen")}
        {progress !== undefined && <span>{progress}%</span>}
      </button>
      <p className={styles.inlineStage} role="status" aria-atomic="true">{t(current)}</p>
      <dialog ref={dialog} className={styles.dialog} aria-labelledby={titleId}
        onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
        <div className={styles.content}>
          <header className={styles.header}>
            <div><h2 id={titleId}>{t("aiProgressTitle")}</h2><p>{t(task)}</p></div>
            <button className="secondary-button action-icon" type="button" onClick={close} aria-label={t("aiProgressDismiss")} autoFocus>
              <X size={20} aria-hidden />
            </button>
          </header>
          <div className={styles.summary} aria-live="polite" aria-atomic="true">
            {progress !== undefined && <>
              <div className={styles.metrics}><strong>{progress}%</strong><span>{t("aiProgressRemaining").replace("{percent}", String(100 - progress))}</span></div>
              <progress value={progress} max={100} aria-label={t("aiProgressTitle")} aria-valuetext={`${progress}% · ${t("aiProgressStageBased")}`} />
              <small>{t("aiProgressStageBased")}</small>
            </>}
            <dl className={styles.stepsSummary}>
              <div><dt>{t("aiProgressCurrent")}</dt><dd>{t(current)}</dd></div>
              <div><dt>{t("aiProgressNext")}</dt><dd>{t(next)}</dd></div>
            </dl>
            {message && <p>{message}</p>}
          </div>
          <ol className={styles.steps}>
            {steps.map((label, index) => {
              const done = state === "complete" || (step !== undefined && index < step);
              const active = state === "active" && step === index;
              return <li key={label} data-done={done || undefined} aria-current={active ? "step" : undefined}>
                {done ? <Check size={16} aria-hidden /> : <Circle size={16} aria-hidden />}
                {t(label)}
              </li>;
            })}
          </ol>
          <footer className={styles.actions}>
            {cancel && <button type="button" className="secondary-button" disabled={cancelDisabled} onClick={cancel}>{t(cancelLabel)}</button>}
            <button type="button" className={retry ? "secondary-button" : "primary-button"} onClick={close}>{t("close")}</button>
            {retry && <button type="button" className="primary-button" onClick={retry}>{t("aiProgressCheckRequest")}</button>}
          </footer>
        </div>
      </dialog>
    </div>
  );
}
