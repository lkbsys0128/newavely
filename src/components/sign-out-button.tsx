"use client";

import { useLanguage } from "@/components/language-provider";
import { CircleAlert, CircleCheck, LoaderCircle, LogOut } from "lucide-react";
import { useId, useRef, useState, type RefObject } from "react";
import { notifyAuthChange } from "@/lib/auth-tab-sync";
import styles from "./sign-out-button.module.css";

export function SignOutButton({ enabled, compact = false }: { enabled: boolean; compact?: boolean }) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const [status, setStatus] = useState<SignOutStatus>("idle");
  const pending = status === "pending";

  async function signOut() {
    if (!enabled || locked.current || !dialog.current?.open) return;
    locked.current = true;
    setStatus("pending");
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 9000);
    try {
      const response = await fetch("/auth/sign-out", {
        method: "POST", credentials: "same-origin", redirect: "error", cache: "no-store",
        headers: { "x-newavely": "sign-out" }, signal: controller.signal,
      });
      if (response.status !== 204) throw new Error("sign_out_unconfirmed");
    } catch {
      locked.current = false;
      setStatus("failed");
      return;
    } finally {
      window.clearTimeout(timer);
    }
    setStatus("done");
    notifyAuthChange("SIGNED_OUT");
    window.location.replace("/");
  }

  return <>
    <button lang={locale} className={compact ? "nav-tool nav-tool-account" : "sign-out-button"}
      aria-label={t("signOut")} title={compact ? t("signOut") : undefined} data-tooltip={compact ? t("signOut") : undefined}
      disabled={!enabled || pending} aria-haspopup="dialog" onClick={() => {
        setStatus("idle");
        dialog.current?.showModal();
      }} type="button">
      {compact ? <LogOut size={18} aria-hidden="true" /> : t("signOut")}
    </button>
    <SignOutDialog dialog={dialog} status={status} preventDismiss={() => locked.current}
      onConfirm={signOut} onReload={() => window.location.reload()} />
  </>;
}

type SignOutStatus = "idle" | "pending" | "failed" | "done";

const dialogCopy = {
  idle: { title: "signOutConfirm", description: "signOutScope", icon: LogOut },
  pending: { title: "signingOut", description: "signOutProgress", icon: LoaderCircle },
  failed: { title: "signOutFailedTitle", description: "signOutFailed", icon: CircleAlert },
  done: { title: "signOutDone", description: "signOutReturning", icon: CircleCheck },
} as const;

export function SignOutDialog({ dialog, status, preventDismiss, onConfirm, onReload }: {
  dialog: RefObject<HTMLDialogElement | null>;
  status: SignOutStatus;
  preventDismiss: () => boolean;
  onConfirm: () => void;
  onReload: () => void;
}) {
  const { t, locale } = useLanguage();
  const id = useId();
  const { title, description, icon: Icon } = dialogCopy[status];
  const canConfirm = status === "idle" || status === "failed";

  function close() {
    if (!preventDismiss()) dialog.current?.close();
  }

  return <dialog ref={dialog} className={styles.dialog} lang={locale} aria-labelledby={id} aria-describedby={id + "-description"}
    data-status={status}
    onCancel={event => { if (preventDismiss()) event.preventDefault(); }}
    onKeyDown={event => { if (event.key === "Escape" && preventDismiss()) event.preventDefault(); }}
    onClick={event => { if (event.target === event.currentTarget) close(); }}>
    <div className={styles.content}>
      <header className={styles.heading}>
        <span className={styles.icon} aria-hidden="true"><Icon size={22} strokeWidth={1.75} /></span>
        <div>
          <h2 id={id}>{t(title)}</h2>
          <p id={id + "-description"} aria-live="polite">{t(description)}</p>
        </div>
      </header>
      <div className={styles.actions}>
        {canConfirm ? <>
          <button type="button" className={styles.secondary} onClick={close}>{t("editorCancel")}</button>
          <button type="button" className={styles.primary} onClick={onConfirm}>
            {t(status === "failed" ? "signOutRetry" : "signOut")}
          </button>
        </> : <button type="button" className={styles.secondary} onClick={onReload}>{t("signOutReload")}</button>}
      </div>
    </div>
  </dialog>;
}
