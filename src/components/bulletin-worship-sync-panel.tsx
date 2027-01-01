"use client";

import Link from "next/link";
import { Check, RefreshCw } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { syncBulletinFromWorship } from "@/app/bulletin/worship-sync-actions";
import type { BulletinSyncResult, BulletinSyncView } from "@/lib/bulletin-worship-sync-server";
import type { BulletinSyncChoice, BulletinSyncConflict } from "@/lib/bulletin-worship-sync";
import { useLanguage } from "./language-provider";
import styles from "./bulletin-worship-sync-panel.module.css";

type Review = { token: string; choices: [string, BulletinSyncChoice][] };
type Run = (input: { date: string; review?: Review }) => Promise<BulletinSyncResult>;
const errors = {
  unavailable: "worshipSyncUnavailable",
  closed: "worshipSyncClosed",
  image: "worshipSyncImage",
  stale: "worshipSyncStale",
  forbidden: "worshipSyncForbidden",
} as const;
const labels = { sermon: "worshipSyncSermon", scripture: "worshipSyncScripture", announcement: "worshipSyncAd", music: "worshipSyncMusic" } as const;

function Material({ value, incoming }: { value: BulletinSyncConflict["current"]; incoming: boolean }) {
  const { t } = useLanguage();
  return <div className={styles.material}>
    <h4>{t(incoming ? "worshipSyncIncoming" : "worshipSyncCurrent")}</h4>
    {value?.title && <strong>{value.title}</strong>}
    <p>{value?.body || t(!value && incoming ? "worshipSyncRemove" : "worshipSyncBlank")}</p>
    {value?.url && <span>{value.url}</span>}
  </div>;
}

export function BulletinWorshipSyncPanel({ date, previewRun }: { date: string; previewRun?: Run }) {
  const { locale, t } = useLanguage();
  const router = useRouter();
  const [pending, start] = useTransition();
  const [view, setView] = useState<BulletinSyncView | null>(null);
  const [choices, setChoices] = useState<Record<string, BulletinSyncChoice>>({});
  const [error, setError] = useState<keyof typeof errors>();
  const [reviewed, setReviewed] = useState(false);

  function run(review?: Review) {
    setError(undefined);
    setReviewed(false);
    start(async () => {
      try {
        const result = await (previewRun ?? syncBulletinFromWorship)({ date, review });
        setChoices({});
        if ("error" in result) {
          setView(null);
          setError(result.error);
          return;
        }
        setView(result.view);
        setReviewed(Boolean(review) && !result.view.conflicts.length);
        if (!previewRun && result.view.updated > 0) router.refresh();
      } catch {
        setView(null);
        setError("unavailable");
      }
    });
  }

  const conflicts = view?.conflicts ?? [];
  return <section className={styles.panel} id="worship-bulletin-sync" lang={locale} aria-busy={pending}>
    <header className={styles.heading}>
      <div><h2>{t("worshipSyncTitle")}</h2><time dateTime={date}>{date}</time></div>
      <button type="button" className="secondary-button" disabled={pending} onClick={() => run()}>
        <RefreshCw size={16} aria-hidden="true" />{t(pending ? "worshipSyncChecking" : "worshipSyncCheck")}
      </button>
    </header>
    {!previewRun && <div className={styles.editionNav}><Link href={`/bulletin?date=${date}`} prefetch={false}>{t("bulletin")}</Link><span>{t("bulletinEditorDraftNotice")}</span></div>}
    {error && <p className={styles.notice} role="alert">{t(errors[error])}</p>}
    {view && <div className={styles.notice} role="status">
      {view.updated > 0 ? <p>{t("worshipSyncApplied").replace("{count}", String(view.updated))}</p>
        : reviewed ? <p>{t("worshipSyncFinished")}</p>
        : !conflicts.length && !view.adsUnavailable ? <p>{t("syncNoChanges")}</p> : null}
      {view.adsUnavailable && <p>{t("worshipSyncAdsUnavailable")}</p>}
      {view.atCapacity && <p>{t("worshipSyncCapacity")}</p>}
    </div>}
    {view && conflicts.length > 0 && <form className={styles.review} onSubmit={event => {
      event.preventDefault();
      run({ token: view.token, choices: conflicts.map(({ key }) => [key, choices[key] ?? "keep"]) });
    }}>
      <h3>{t("worshipSyncReview")} <span>{conflicts.length}</span></h3>
      {conflicts.map((conflict, index) => {
        const title = conflict.source?.title ?? conflict.current?.title;
        return <details className={styles.item} key={conflict.key} open={conflicts.length === 1 || index === 0}>
          <summary>{t(labels[conflict.kind])}{title && <span>{title}</span>}</summary>
          <div className={styles.comparison}>
            <Material value={conflict.current} incoming={false} />
            <Material value={conflict.source} incoming />
          </div>
          <fieldset className={styles.choices} aria-label={t(labels[conflict.kind])} disabled={pending}>
            {(["keep", "replace"] as const).map(choice => <label key={choice}>
              <input type="radio" name={conflict.key} checked={(choices[conflict.key] ?? "keep") === choice}
                onChange={() => setChoices(previous => ({ ...previous, [conflict.key]: choice }))} />
              {t(choice === "keep" ? "worshipSyncKeep" : "worshipSyncReplace")}
            </label>)}
          </fieldset>
        </details>;
      })}
      <button className="primary-button" type="submit" disabled={pending}><Check size={16} aria-hidden="true" />{t("worshipSyncFinish")}</button>
    </form>}
    {view && <p className={styles.hint}>{t("worshipSyncAdLinks")}</p>}
  </section>;
}
