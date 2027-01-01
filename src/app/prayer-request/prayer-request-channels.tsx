"use client";

import { newUuid } from "@/lib/browser-compat";
import { useId, useRef, useState, useTransition, type KeyboardEvent, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { submitPrayerTeamRequest } from "./actions";
import styles from "./prayer-request.module.css";

export function PrayerRequestChannels({ personal, canReadInbox }: { personal: ReactNode; canReadInbox: boolean }) {
  const { t, locale } = useLanguage();
  const router = useRouter();
  const [channel, setChannel] = useState<"personal" | "team">("personal");
  const [named, setNamed] = useState(false);
  const [status, setStatus] = useState<MessageKey>();
  const [pending, startTransition] = useTransition();
  const requestId = useRef<string | null>(null);
  const personalTab = useRef<HTMLButtonElement>(null);
  const teamTab = useRef<HTMLButtonElement>(null);
  const nameInput = useRef<HTMLInputElement>(null);
  const messageInput = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  function handleTabKeys(event: KeyboardEvent<HTMLDivElement>) {
    const { key } = event;
    if (key !== "Home" && key !== "End" && key !== "ArrowLeft" && key !== "ArrowRight") return;
    event.preventDefault();
    const next = key === "Home" || (key !== "End" && channel === "team") ? "personal" : "team";
    setChannel(next);
    (next === "personal" ? personalTab : teamTab).current?.focus();
  }

  function resetSubmission() {
    requestId.current = null;
    setStatus(undefined);
  }

  function selectIdentity(next: boolean) {
    setNamed(next);
    resetSubmission();
  }

  function handleIdentityKeys(event: KeyboardEvent<HTMLFieldSetElement>) {
    if (!["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
    event.preventDefault();
    event.currentTarget.querySelector<HTMLButtonElement>('[aria-checked="false"]')?.focus();
    selectIdentity(!named);
  }

  function sendRequest() {
    const messageField = messageInput.current;
    if (pending || !messageField) return;
    for (const field of [nameInput.current, messageField]) {
      if (!field) continue;
      field.setCustomValidity(field.value.trim() ? "" : t("pastoralPrayerRequired"));
      if (!field.reportValidity()) return;
    }
    const id = requestId.current ??= newUuid();
    const message = messageField.value.trim();
    const input = named ? { id, named: true, name: nameInput.current?.value.trim(), message } : { id, named: false, message };
    startTransition(async () => {
      try {
        const { error } = await submitPrayerTeamRequest(input);
        if (error) {
          setStatus(error);
          return;
        }
        messageField.value = "";
        setNamed(false);
        requestId.current = null;
        setStatus("pastoralPrayerReceived");
        if (canReadInbox) router.refresh();
      } catch {
        setStatus("pastoralPrayerFailed");
      }
    });
  }

  return <div lang={locale}>
    <div className={styles.tabs} role="tablist" aria-label={t("pastoralPrayerChannel")} onKeyDown={handleTabKeys}>
      <button type="button" role="tab" id={`${id}-personal-tab`} ref={personalTab}
        aria-selected={channel === "personal"} aria-controls={`${id}-personal`} tabIndex={channel === "personal" ? 0 : -1}
        onClick={() => setChannel("personal")}>{t("pastoralPrayerPersonal")}</button>
      <button type="button" role="tab" id={`${id}-team-tab`} ref={teamTab}
        aria-selected={channel === "team"} aria-controls={`${id}-team`} tabIndex={channel === "team" ? 0 : -1}
        onClick={() => setChannel("team")}>{t("pastoralPrayerTeam")}</button>
    </div>
    <div id={`${id}-personal`} role="tabpanel" aria-labelledby={`${id}-personal-tab`} hidden={channel !== "personal"}>
      {personal}
    </div>
    <div id={`${id}-team`} role="tabpanel" aria-labelledby={`${id}-team-tab`} hidden={channel !== "team"}>
      <div className={styles.panel}>
        <div className={styles.panelIntro}>
          <dl className={styles.recipient}><dt>{t("pastoralPrayerRecipient")}</dt><dd>{t("pastoralPrayerTeam")}</dd></dl>
          <p className={styles.lead}>{t("pastoralPrayerTeamIntro")}</p>
        </div>
        <div className={styles.details}>
          <fieldset className={styles.identity} role="radiogroup" aria-describedby={`${id}-identity-hint`} onKeyDown={handleIdentityKeys} disabled={pending}>
            <legend>{t("pastoralPrayerIdentity")}</legend>
            <div className={styles.choices}>
              <button type="button" role="radio" aria-checked={!named} tabIndex={named ? -1 : 0}
                onClick={() => selectIdentity(false)}>{t("pastoralPrayerAnonymous")}</button>
              <button type="button" role="radio" aria-checked={named} tabIndex={named ? 0 : -1}
                onClick={() => selectIdentity(true)}>{t("pastoralPrayerNamed")}</button>
            </div>
            <p className={styles.note} id={`${id}-identity-hint`} aria-live="polite">
              {t(named ? "pastoralPrayerNamedHint" : "pastoralPrayerAnonymousHint")}
            </p>
          </fieldset>
          {named && <label className={styles.field}>
            {t("pastoralPrayerName")}
            <input ref={nameInput} type="text" autoComplete="off" maxLength={80} required disabled={pending} onChange={event => {
              event.currentTarget.setCustomValidity("");
              resetSubmission();
            }} />
          </label>}
          <label className={styles.field}>
            {t("pastoralPrayerMessage")}
            <textarea ref={messageInput} rows={4} maxLength={1200} required disabled={pending} onChange={event => {
              event.currentTarget.setCustomValidity("");
              resetSubmission();
            }} />
          </label>
          <div className={styles.previewAction}>
            <button className="primary-button" type="button" disabled={pending} onClick={sendRequest}>
              {t(pending ? "pastoralPrayerSending" : "pastoralPrayerSend")}
            </button>
            <p className={status === "pastoralPrayerReceived" ? styles.checked : styles.error} role="status">{status ? t(status) : null}</p>
          </div>
        </div>
      </div>
    </div>
  </div>;
}
