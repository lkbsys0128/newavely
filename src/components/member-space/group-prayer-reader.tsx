"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { ArrowLeft, ArrowRight, ChevronRight, LockKeyhole, RefreshCw, X } from "lucide-react";
import type { groupPrayerReading } from "@/lib/group-prayer-reading";
import { useLanguage } from "../language-provider";
import styles from "./group-prayer-reader.module.css";

function Shore() {
  return (
    <svg className={styles.shore} viewBox="0 0 200 100" aria-hidden="true" focusable="false">
      <circle cx="126" cy="42" r="31" fill="var(--halo)" />
      <circle cx="126" cy="42" r="22" fill="var(--sun)" />
      <path fill="var(--far)" d="M0 78 Q23 74 43 64 T88 61 Q112 69 144 53 T200 39 V100 H0Z" />
      <path fill="var(--lake)" d="M0 71 Q61 67 98 70 L200 65 V100 H0Z" />
      <path stroke="var(--glint)" strokeWidth="1.6" strokeLinecap="round"
        d="M112 72h31m-23 4h13m-25 5h29m-16 5h10" />
      <path fill="var(--near)" d="M200 55 Q170 62 154 78 L117 92 Q95 97 51 100 H200Z" />
      <path stroke="var(--branch)" strokeWidth="2.4" strokeLinecap="round" d="M165 68V35m-9 10h18" />
      <path fill="none" stroke="var(--branch)" strokeWidth="1.45" strokeLinecap="round"
        d="M65 34q6-1 9 3q2-5 7-6m-31 13q5 0 7 3q2-4 6-4" />
    </svg>
  );
}

export function PrayerWindow({ children, sample = false }: { children: ReactNode; sample?: boolean }) {
  const { t, locale } = useLanguage();
  const modal = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState(false);
  const title = useId();
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const dialog = modal.current;
    const close = () => dialog?.close();
    const hide = () => { if (document.hidden) close(); };
    const previous = document.documentElement.style.overflow;
    document.documentElement.style.overflow = "hidden";
    window.addEventListener("pagehide", close);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("pagehide", close);
      document.removeEventListener("visibilitychange", hide);
      document.documentElement.style.overflow = previous;
    };
  }, [open]);

  return (
    <div className={styles.moment} lang={locale}>
      <button className={styles.invite} type="button" aria-haspopup="dialog" aria-controls={id}
        onClick={() => {
          modal.current?.showModal();
          setOpen(true);
        }}>
        <Shore />
        <strong>{t("mxPrayTogether")}</strong>
        <span>{t("mxPrayOpen")}<ChevronRight size={17} aria-hidden /></span>
      </button>
      <dialog id={id} ref={modal} aria-labelledby={title} className={styles.dialog}
        onClose={() => setOpen(false)} onClick={e => { if (e.target === e.currentTarget) e.currentTarget.close(); }}>
        <PrayerSheet titleId={title} sample={sample} close={() => modal.current?.close()}>
          {open && children}
        </PrayerSheet>
      </dialog>
    </div>
  );
}

// The postcard and the standalone reader each own one native dialog.
export function PrayerSheet({ children, titleId, sample, close, back }: {
  children: ReactNode; titleId: string; sample: boolean; close: () => void; back?: () => void;
}) {
  const { t } = useLanguage();
  return <div className={styles.sheet}>
    <header className={styles.top}>
      <h2 id={titleId} tabIndex={-1}>{t("mxPrayTogether")}</h2>
      <button type="button" className={styles.icon} aria-label={t("close")} onClick={close}>
        <X size={21} aria-hidden />
      </button>
    </header>
    <div className={styles.content}>{children}</div>
    <footer className={styles.footer}>
      <small><LockKeyhole size={14} aria-hidden />{t(sample ? "mxPrayDemo" : "mxPrayPrivate")}</small>
      <button className={styles.done} type="button" onClick={back ?? close}>
        {back && <ArrowLeft size={17} aria-hidden />}{t(back ? "mxPrayReturn" : "mxPrayClose")}
      </button>
    </footer>
  </div>;
}

export function PrayerReading({ reading, refresh }: {
  reading: ReturnType<typeof groupPrayerReading>; refresh?: () => void;
}) {
  const { t, locale } = useLanguage();
  const [offset, setOffset] = useState(0);
  const count = reading?.items.length ?? 0;
  const topic = reading && count ? reading.items[(reading.first + offset) % count] : null;
  const text = useRef<HTMLElement>(null);
  function move(step: number) {
    if (text.current) text.current.scrollTop = 0;
    setOffset(value => (value + step + count) % count);
  }

  return <>
    <article ref={text} className={styles.topic} tabIndex={0} aria-live="polite" aria-atomic="true">
      {topic ? <>
        <h3 dir="auto">{topic.name}</h3>
        <p className={styles.body} dir="auto">{topic.body}</p>
        <small>{t("mxGroupUntil")} · <time dateTime={topic.until}>{new Date(topic.until).toLocaleString(locale, {
          timeZone: "America/Los_Angeles", month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
        })}</time></small>
      </> : <>
        <h3>{t(reading ? "mxPrayEmpty" : "mxNoGroup")}</h3>
        <p className={styles.body}>{t(reading ? "mxPrayForGroup" : "mxPrayForCommunity")}</p>
      </>}
    </article>
    {(count > 1 || refresh) && <div className={styles.controls}>
      {count > 1 && <button type="button" onClick={() => move(-1)}>
        <ArrowLeft size={17} aria-hidden />{t("mxPrayPrevious")}
      </button>}
      {refresh && <button className={styles.icon} type="button" aria-label={t("mxRefresh")} onClick={refresh}>
        <RefreshCw size={17} aria-hidden />
      </button>}
      {count > 1 && <button type="button" onClick={() => move(1)}>
        {t("mxPrayNext")}<ArrowRight size={17} aria-hidden />
      </button>}
    </div>}
  </>;
}
