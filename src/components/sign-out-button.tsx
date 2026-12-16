"use client";

import { createClient } from "@/lib/supabase/browser";
import { useLanguage } from "@/components/language-provider";
import { LogOut } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import styles from "./sign-out-button.module.css";

export function SignOutButton({ enabled, compact = false }: { enabled: boolean; compact?: boolean }) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const title = useId();
  const [status, setStatus] = useState<"idle" | "pending" | "failed" | "slow">("idle");
  const pending = status === "pending" || status === "slow";

  useEffect(() => {
    // A previous signed-in page can be restored from the browser's back/forward cache.
    const resume = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", resume);
    return () => window.removeEventListener("pageshow", resume);
  }, []);

  useEffect(() => {
    if (status !== "pending") return;
    const timer = window.setTimeout(() => setStatus("slow"), 15000);
    return () => window.clearTimeout(timer);
  }, [status]);

  async function signOut() {
    if (!enabled || locked.current || !dialog.current?.open) return;
    locked.current = true;
    setStatus("pending");
    try {
      const { error } = await createClient().auth.signOut({ scope: "global" });
      if (error) throw error;
      window.location.replace("/");
    } catch {
      locked.current = false;
      setStatus("failed");
    }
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
        <h2 id={title}>{t("signOutConfirm")}</h2>
        <p id={title + "-scope"}>{t("signOutScope")}</p>
        {status === "failed" && <p role="alert">{t("signOutFailed")}</p>}
        {status === "slow" && <p role="status">{t("signOutSlow")}</p>}
        <div className={styles.actions}>
          {status === "slow" ?
            <button type="button" className="secondary-button" onClick={() => window.location.reload()}>{t("signOutReload")}</button> :
            <button type="button" className="secondary-button" disabled={pending} onClick={() => dialog.current?.close()}>{t("editorCancel")}</button>}
          <button type="button" className="primary-button" disabled={pending} aria-busy={pending} onClick={signOut}>
            {t(pending ? "signingOut" : "signOut")}
          </button>
        </div>
      </div>
    </dialog>
  </>;
}
