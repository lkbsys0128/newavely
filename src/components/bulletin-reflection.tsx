"use client";

import { useState } from "react";
import { useLanguage } from "./language-provider";
import { reflectionParts } from "@/lib/bulletin-reflection";
import styles from "./bulletin-reflection.module.css";

export function BulletinReflection({ text }: { text: string }) {
  const { t, locale } = useLanguage();
  const [revealed, setRevealed] = useState<Set<number>>(() => new Set());
  const parts = reflectionParts(text);
  return <div className={styles.reflection}>
    {parts.some(part => part.answer) ? <p className={styles.hint} lang={locale}>{t("bulletinReflectionHint")}</p> : null}
    <p className={styles.text}>{parts.map((part, index) => part.answer ? <button key={index} type="button" className={styles.blank}
      aria-pressed={revealed.has(index)} aria-label={revealed.has(index) ? `${part.text} · ${t("bulletinReflectionHide")}` : `${t("bulletinReflectionReveal")} ${parts.slice(0, index + 1).filter(item => item.answer).length}`}
      onClick={() => setRevealed(old => { const next = new Set(old); if (next.has(index)) next.delete(index); else next.add(index); return next; })}>
      <span aria-hidden={!revealed.has(index)} style={{ visibility: revealed.has(index) ? "visible" : "hidden" }}>{part.text}</span>
    </button> : <span key={index}>{part.text}</span>)}</p>
  </div>;
}
