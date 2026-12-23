"use client";

import { useLanguage } from "@/components/language-provider";
import { LogOut } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./sign-out-button.module.css";

export function SignOutButton({ enabled, compact = false }: { enabled: boolean; compact?: boolean }) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const title = useId();
  const [status, setStatus] = useState<"idle" | "pending" | "failed" | "done">("idle");
  const pending = status === "pending";

  useEffect(() => {
    // A previous signed-in page can be restored from the browser's back/forward cache.
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    // Server-side sign-out does not send the browser SDK's cross-tab event.
    const signedOutElsewhere = (event: StorageEvent) => {
      if (event.key === "newavely:signed-out" && event.newValue) window.location.replace("/");
    };
    window.addEventListener("pageshow", resume);
    window.addEventListener("storage", signedOutElsewhere);
    return () => {
      window.removeEventListener("pageshow", resume);
      window.removeEventListener("storage", signedOutElsewhere);
    };
  }, []);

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
    try { localStorage.setItem("newavely:signed-out", String(Date.now())); } catch { /* Storage may be disabled. */ }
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
    <dialog ref={dialog} className={styles.dialog} lang={locale} aria-labelledby={title} aria-describedby={title + "-scope"}
      onCancel={event => { if (locked.current) event.preventDefault(); }}
      onClick={event => { if (event.target === event.currentTarget && !locked.current) dialog.current?.close(); }}>
      <div className={styles.content}>
        <h2 id={title}>{t(status === "done" ? "signOutDone" : "signOutConfirm")}</h2>
        <p id={title + "-scope"} role={status === "failed" ? "alert" : undefined}>
          {t(status === "done" ? "signOutReturning" : status === "failed" ? "signOutFailed" : "signOutScope")}
        </p>
        <div className={styles.actions}>
          {status === "idle" || status === "failed" ?
            <button type="button" className="secondary-button" onClick={() => dialog.current?.close()}>{t("editorCancel")}</button> :
            <button type="button" className="secondary-button" onClick={() => window.location.reload()}>{t("signOutReload")}</button>}
          {status !== "done" && <button type="button" className="primary-button" disabled={pending} aria-busy={pending} onClick={signOut}>
            {t(pending ? "signingOut" : status === "failed" ? "signOutRetry" : "signOut")}
          </button>}
        </div>
      </div>
    </dialog>
  </>;
}
