"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { Trash2 } from "lucide-react";
import { deleteBulletin } from "@/app/bulletin/actions";
import { useLanguage } from "@/components/language-provider";
import type { Bulletin } from "@/lib/bulletin";
import styles from "./bulletin-delete-dialog.module.css";

export function BulletinDeleteDialog({ bulletin, latest, onClose, onDeleted }: {
  bulletin: Bulletin; latest: boolean; onClose: () => void; onDeleted: () => void;
}) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const locked = useRef(false);
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState("");
  useEffect(() => {
    const element = dialog.current;
    element?.showModal();
    return () => element?.close();
  }, []);
  function close() { if (!locked.current) onClose(); }
  function remove() {
    if (locked.current) return;
    locked.current = true;
    setError("");
    startTransition(async () => {
      try {
        const result = await deleteBulletin({ date: bulletin.event_date, version: bulletin.version });
        if (result.ok) { onDeleted(); return; }
        setError(t(result.error === "conflict" ? "bulletinDeleteConflict" : result.error === "forbidden" ? "bulletinDeleteForbidden" : "bulletinDeleteFailed"));
      } catch { setError(t("bulletinDeleteFailed")); }
      finally { locked.current = false; }
    });
  }
  return <dialog ref={dialog} className={styles.dialog} lang={locale} aria-labelledby="bulletin-delete-title" aria-describedby="bulletin-delete-description"
    onCancel={(event) => { event.preventDefault(); close(); }} onClick={(event) => { if (event.target === event.currentTarget) close(); }}>
    <div className={styles.content}>
      <h2 id="bulletin-delete-title">{t("bulletinDeleteTitle")}</h2>
      <p className={styles.target}><time dateTime={bulletin.event_date}>{bulletin.event_date}</time><strong>{bulletin.draft_title || bulletin.title}</strong></p>
      <p id="bulletin-delete-description">{t("bulletinDeleteWarning")}</p>
      {latest ? <p>{t("bulletinDeleteLatest")}</p> : null}
      {error ? <p role="alert">{error}</p> : null}
      <div className={styles.actions}>
        <button type="button" className="secondary-button" disabled={pending} onClick={close} autoFocus>{t("bulletinSyncCancel")}</button>
        <button type="button" className="danger-button" disabled={pending} onClick={remove}><Trash2 size={17} aria-hidden="true" />{t(pending ? "bulletinDeleting" : "bulletinDelete")}</button>
      </div>
    </div>
  </dialog>;
}
