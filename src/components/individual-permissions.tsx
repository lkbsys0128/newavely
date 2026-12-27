"use client";

import { HealthInputHint } from "@/components/health-input-hint";

import { X } from "lucide-react";
import { useEffect, useId, useRef, useState, useTransition } from "react";
import { submitIndividualChange } from "@/app/permissions/actions";
import type { MessageKey } from "@/lib/i18n";
import { allowed, taskDescriptions, individualKeys, permissionName, requiresOwnerGrant, type IndividualAccess, type IndividualKey, type RoleTarget } from "@/lib/permission-center";
import { roleViewLabels } from "@/lib/role-view";
import type { Role } from "@/lib/rbac";
import { useLanguage } from "./language-provider";
import styles from "./permission-center.module.css";

export type AccessChoice = {
  mode: "individual"; target: RoleTarget; key: IndividualKey;
  action: "request" | "cancel" | "grant" | "review" | "revoke"; item?: IndividualAccess;
};

const statuses = {
  pending:"pcRequests", granted:"pcApproved", cancelled:"pcCancelled",
  rejected:"pcRejected", revoked:"pcRevoked", expired:"pcExpire",
} as const;

export function AccessHistory({ items }: {items:IndividualAccess[]}) {
  const { locale, t } = useLanguage();
  if (!items.length) return null;
  return <details className={styles.history}>
    <summary>{t("pcAccessHistory")}</summary>
    {items.map(item => <div className={styles.row} key={item.id}>
      <div>{t(permissionName(item.capability))}
        <p>{new Date(item.updated_at).toLocaleDateString(locale === "ko" ? "ko-KR" : "en-US", {timeZone:"America/Los_Angeles"})}</p>
        {item.decision && <p>{item.decision}</p>}
      </div>
      <strong>{t(statuses[item.status])}</strong>
    </div>)}
  </details>;
}

export function AccessControls({ target, items, select, managerRole }: {
  target:RoleTarget; items:IndividualAccess[]; select:(choice:AccessChoice)=>void; managerRole:Role;
}) {
  const { t } = useLanguage();
  return <section>
    <h3>{t("pcIndividual")}</h3>
    {!target.linked ? <p>{t("pcUnlinked")}</p> : individualKeys.filter(key => !requiresOwnerGrant(key) || managerRole === "owner").map(key => {
      const item = items.find(row => row.capability === key && (row.status === "pending" || row.status === "granted"));
      const action = item?.status === "pending" ? "review" : item ? "revoke" : "grant";
      return <div key={key} className={styles.row}>
        <div>{t(permissionName(key))}{item?.expires_on && <p>{t("pcExpiry")} {item.expires_on}</p>}</div>
        {allowed(target.role,key) ? <span>{t("pcDefault")}</span> :
          <button type="button" className={styles.action}
            onClick={() => select({mode:"individual",target,key,action,item})}>
            {t(action === "review" ? "pcReview" : action === "grant" ? "pcGrant" : "pcRevoke")}
          </button>}
      </div>;
    })}
    <AccessHistory items={items}/>
  </section>;
}

export function AccessDialog({ choice, close }: {choice:AccessChoice; close:(message?:MessageKey)=>void}) {
  const { t } = useLanguage();
  const { target, key, action, item } = choice;
  const hint = key in taskDescriptions ? taskDescriptions[key as keyof typeof taskDescriptions] : null;
  const dialog = useRef<HTMLDialogElement>(null);
  const noteHintId = useId();
  const [reason,setReason] = useState("");
  const [until,setUntil] = useState("");
  const [error,setError] = useState<MessageKey>();
  const [busy,start] = useTransition();
  const label = {request:"pcRequest",cancel:"pcCancel",grant:"pcGrant",review:"pcReview",revoke:"pcRevoke"} as const;
  useEffect(() => {
    const el = dialog.current!;
    el.showModal();
    return () => el.close();
  },[]);
  function submit(reject = false) {
    if (busy) return;
    start(async () => {
      try {
        const result = await submitIndividualChange({
          memberId:target.id, expectedRole:target.role, capability:key, id:item?.id,
          operation:action === "review" ? (reject ? "reject" : "approve") : action,
          reason:reason.trim(), expiresOn:reject ? undefined : until || undefined,
        });
        if (result.error) setError(result.error);
        else close(action === "request" ? "pcSent" : "pcDone");
      } catch { setError("pcError"); }
    });
  }
  return <dialog ref={dialog} className={styles.dialog} aria-labelledby="access-title"
    onCancel={e => {e.preventDefault(); if (!busy) close();}}
    onClick={e => {if (e.target === e.currentTarget && !busy) close();}}>
    <div className={styles.body}>
      <header className={styles.row}>
        <h2 id="access-title">{t(label[action])}</h2>
        <button className={styles.action} disabled={busy} aria-label={t("close")} onClick={() => close()}><X size={20}/></button>
      </header>
      <div><strong>{target.name} · {t(roleViewLabels[target.role])}</strong>
        <h3>{t(permissionName(key))}</h3><p>{t("pcKeep")}</p>
        {hint && <p>{t(hint)}</p>}
        {item?.reason && <p>{t("pcReason")}: {item.reason}</p>}
      </div>
      {(action === "review" || action === "grant") && <label>{t("pcUntil")}
        <input type="date" value={until} onChange={e => setUntil(e.target.value)} disabled={busy}/>
      </label>}
      {action !== "cancel" && <>
        <label>{t(action === "request" ? "pcReason" : "pcDecision")}
          <textarea rows={3} maxLength={400} value={reason} disabled={busy} aria-describedby={noteHintId}
            onChange={e => setReason(e.target.value)} />
        </label>
        <HealthInputHint id={noteHintId} />
      </>}
      {error && <p role="alert">{t(error)}</p>}
      <footer>
        {action === "review" && <button className="secondary-button" disabled={busy} onClick={() => submit(true)}>{t("pcReject")}</button>}
        <button className={action === "revoke" ? "danger-button" : "primary-button"}
          disabled={busy || (action === "request" && !reason.trim())} onClick={() => submit()}>
          {t(busy ? "pcProcessing" : action === "review" ? "pcGrantApprove" : label[action])}
        </button>
      </footer>
    </div>
  </dialog>;
}
