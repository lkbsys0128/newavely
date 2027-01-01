"use client";

import { useId, useRef, useState, type ReactNode } from "react";
import { Copy, MailOpen, MoveRight, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { dailyPostcard } from "@/lib/daily-postcard";
import styles from "./daily-postcard.module.css";
import { usePostcardDraft } from "./use-postcard-draft";
import type { PostcardStarter } from "@/lib/daily-postcard";

function Stamp({ theme }: { theme: string }) {
  return <span className={styles.stamp} aria-hidden="true">
    <span className={styles.paper}>
      <span className={styles.art} style={{ backgroundImage: `url("/newave/postcards/${theme}.webp")` }} />
    </span>
    <span className={styles.seal} />
  </span>;
}

function PostcardNote({ note, privacy, starters, thanks }: {
  note: [string, string]; privacy: string; starters?: PostcardStarter[]; thanks: boolean;
}) {
  const { t } = useLanguage();
  const [choice, setChoice] = useState<number>();
  const suggestion = choice === undefined ? undefined : starters?.[choice];
  const { field, ready, feedback, changed, insertStarter, copyNote } =
    usePostcardDraft(!!starters, () => setChoice(undefined));
  const label = t(thanks ? "homeThanksExamples" : "homeGreetingExamples");
  const copied = t(thanks ? "homeThanksCopied" : "homeGreetingCopied");
  const manual = t(thanks ? "homeThanksManual" : "homeGreetingManual");
  return <>
    {starters && <div className={styles.starters} role="group" aria-label={label}>
      <span>{label}</span>
      <div className={styles.choices}>
        {starters.map(({ label }, index) =>
          <button key={index} type="button" data-starter={index} aria-pressed={choice === index}
            onClick={() => setChoice(choice === index ? undefined : index)}>{label}</button>)}
      </div>
      <div aria-live="polite" aria-atomic="true">
        {suggestion && <div className={styles.suggestion}>
          <p>{suggestion.text}</p>
          <button type="button" data-apply-starter onClick={() => insertStarter(suggestion.text)}>
            {t(ready ? "homeStarterAppend" : "homeStarterUse")}<MoveRight size={17} aria-hidden />
          </button>
        </div>}
      </div>
    </div>}
    <label>{note[0]}
      <textarea ref={field} rows={3} placeholder={note[1]} autoComplete="off" spellCheck={false}
        aria-describedby={privacy} onChange={starters ? event => changed(event.currentTarget.value) : undefined} />
    </label>
    {starters && <div className={styles.copyRow}>
      <button type="button" data-copy-note disabled={!ready} onClick={copyNote}>
        <Copy size={16} aria-hidden />{t(thanks ? "homeThanksCopy" : "homeGreetingCopy")}
      </button>
      <small role="status">{feedback && (feedback === "copied" ? copied : manual)}</small>
    </div>}
  </>;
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
      <span className={styles.action}><span>{copy.action}</span><MoveRight size={21} aria-hidden /></span>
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
          <PostcardNote note={copy.note} privacy={id + "-privacy"} starters={copy.starters} thanks={card.id === "thanks"} />
          <small id={id + "-privacy"}>{t(card.id === "greeting" ? "homeGreetingPrivacy"
            : card.id === "thanks" ? "homeThanksPrivacy" : "homePostcardPrivacy")}</small>
          {children}
        </div>
      </div>
    </dialog>
  </div>;
}
