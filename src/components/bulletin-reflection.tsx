"use client";

import { authoredLanguage } from "@/lib/content-language";
import { useState } from "react";
import { useLanguage } from "./language-provider";
import { reflectionParts, reflectionParagraphs, type ReflectionNote } from "@/lib/bulletin-reflection";
import { ChevronDown } from "lucide-react";
import styles from "./bulletin-reflection.module.css";

export function BulletinReflection({ text, notes = [] }: { text: string; notes?: ReflectionNote[] }) {
  const { t, locale } = useLanguage();
  return <div className={styles.reflection}>
    {reflectionParts(text).some(part => part.answer) ? <p className={styles.hint} lang={locale}>{t("bulletinReflectionHint")}</p> : null}
    <div className={styles.items}>{reflectionParagraphs(text).map((paragraph, index) => {
      const note = notes.find(item => item.text === paragraph)?.note.trim();
      return <div className={styles.item} key={`${index}-${paragraph}`}>
        <ReflectionText text={paragraph} point={index + 1} />
        {note ? <details className={styles.notes}>
          <summary aria-label={`${index + 1}. ${t("bulletinReflectionNotesShow")}`}><ChevronDown size={16} aria-hidden="true" /><span lang={locale}>{t("bulletinReflectionNotesShow")}</span></summary>
          <p lang={authoredLanguage(note)}>{note}</p>
        </details> : null}
      </div>;
    })}</div>
  </div>;
}

function ReflectionText({ text, point }: { text: string; point: number }) {
  const { t } = useLanguage();
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const parts = reflectionParts(text);
  return <p className={styles.text}>{parts.map((part, index) => part.answer ? <button key={index} type="button" className={styles.blank}
      aria-pressed={revealed.has(index)} aria-label={revealed.has(index) ? `${part.text} · ${t("bulletinReflectionHide")}` : `${t("bulletinReflectionReveal")} ${point}-${parts.slice(0, index + 1).filter(item => item.answer).length}`}
      onClick={() => setRevealed(old => { const next = new Set(old); if (next.has(index)) next.delete(index); else next.add(index); return next; })}>
      <span lang={authoredLanguage(part.text)} aria-hidden={!revealed.has(index)} style={{ visibility: revealed.has(index) ? "visible" : "hidden" }}>{part.text}</span>
    </button> : <span key={index} lang={authoredLanguage(part.text)}>{part.text}</span>)}</p>;
}
