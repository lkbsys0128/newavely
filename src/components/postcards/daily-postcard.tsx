"use client";

import { useId, useRef, type ReactNode } from "react";
import { MailOpen, MoveRight, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { dailyPostcard } from "@/lib/daily-postcard";
import styles from "./daily-postcard.module.css";

function Stamp({ theme }: { theme: string }) {
  return <span className={styles.stamp} aria-hidden="true">
    <span className={styles.paper}>
      <span className={styles.art} style={{ backgroundImage: `url("/newave/postcards/${theme}.webp")` }} />
    </span>
    <span className={styles.seal} />
  </span>;
}

export function DailyPostcard({ today, children }: { today: string; children?: ReactNode }) {
  const { locale, t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const card = dailyPostcard(today);
  if (!card) return null;
  const copy = card[locale];
  const title = <span className={styles.heading}>
    <MailOpen size={17} strokeWidth={1.65} aria-hidden />
    {t("homeRecommendation")}<span>{copy.topic}</span>
  </span>;

  // Input lives only in this day's dialog. Never send a postcard or persist its draft.
  return <div className={styles.wrapper} data-theme-id={card.id} lang={locale} key={today}>
    <button type="button" className={styles.card} data-postcard={card.id}
      aria-haspopup="dialog" aria-controls={id} onClick={() => dialog.current?.showModal()}>
      {title}
      <strong className={styles.question}>{copy.question}</strong>
      <span className={styles.action}>{copy.action}<MoveRight size={21} aria-hidden /></span>
      <Stamp theme={card.id} />
    </button>
    <dialog id={id} ref={dialog} className={styles.dialog} aria-labelledby={id + "-title"}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.panel}>
        <div className={styles.cover}>
          <div className={styles.toolbar}>
            <h2 id={id + "-title"}>{title}</h2>
            <button type="button" aria-label={t("close")} onClick={() => dialog.current?.close()}>
              <X size={20} aria-hidden />
            </button>
          </div>
          <div className={styles.message}>
            <p className={styles.question}>{copy.question}</p>
            <Stamp theme={card.id} />
          </div>
        </div>
        <div className={styles.fields}>
          {copy.extra && <label>{copy.extra[0]}
            <input type="text" placeholder={copy.extra[1]} autoComplete="off" spellCheck={false}
              aria-describedby={id + "-privacy"} />
          </label>}
          <label>{copy.note[0]}
            <textarea rows={3} placeholder={copy.note[1]} autoComplete="off" spellCheck={false}
              aria-describedby={id + "-privacy"} />
          </label>
          <small id={id + "-privacy"}>{t("homePostcardPrivacy")}</small>
          {children}
        </div>
      </div>
    </dialog>
  </div>;
}
