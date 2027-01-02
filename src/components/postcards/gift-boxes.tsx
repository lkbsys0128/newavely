"use client";

import { useEffect, useId, useRef, useState } from "react";
import { Gift, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import { giftBit, giftWeeks, type GiftWeek, type Seed } from "@/lib/daily-postcard";
import { EdenGarden } from "./eden-garden";
import { Ornament, rewards } from "./garden-rewards";
import styles from "./gifts.module.css";

function Parcel() {
  return <g>
    <g className={styles.box}>
      <path fill="#783623" d="M-12-4h24v15h-24Z"/>
      <path fill="var(--wrap)" d="M-11-3h22v13h-22Z"/>
      <path fill="#ffefac" opacity=".55" d="M-11-2H6V8h-17Z"/>
      <path fill="var(--bow)" d="M-2-3h4v13h-4Z"/>
      <g className={styles.lid}>
        <path fill="#783623" d="M-14-7h28v6h-28Z"/>
        <path fill="var(--wrap)" d="M-13-6h26v4h-26Z"/>
        <path fill="#ffefac" opacity=".7" d="M-13-6h22v2h-22Z"/>
        <path fill="var(--bow)" d="M-2-2v-5h-6v-5h5v2h6v-2h5v5H2v5ZM-6-10v2h3v-2Zm9 0v2h3v-2Z" fillRule="evenodd"/>
      </g>
    </g>
  </g>;
}

export type GiftCollection = {
  opened: number; count: number; claim: (week: GiftWeek) => Promise<void>;
};

export function GiftBoxes({ current, seed, opened, count, claim, quick = false }: GiftCollection & {
  current: number; seed: Seed; quick?: boolean;
}) {
  const { locale, t } = useLanguage();
  const id = useId();
  const modal = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<GiftWeek>();
  const [phase, setPhase] = useState<"waiting" | "reveal" | "saved" | "error">("saved");
  const waiting = phase === "waiting";
  const ready = giftWeeks.filter(n => n <= current && !(opened & giftBit(n)));
  const label = (n: GiftWeek) => t("treeWeek").replace("{n}", String(n));
  const openLabel = (n: GiftWeek) => t("giftOpen").replace("{week}", label(n));

  async function open(n: GiftWeek) {
    if (waiting) return;
    select(n);
    if (opened & giftBit(n)) return setPhase("saved");
    setPhase("waiting");
    try {
      await claim(n);
      setPhase("reveal");
    } catch {
      setPhase("error");
    }
  }

  useEffect(() => {
    if (selected && !modal.current?.open) modal.current?.showModal();
  }, [selected]);

  if (quick && !selected && !ready.length) return null;
  return <div className={styles.collection} data-theme-gift={seed} data-quick-gift={quick}>
    {quick ? ready.length > 0 && <button type="button" className={styles.invite} disabled={waiting}
      data-claim={ready[0]} onClick={() => open(ready[0])}><Gift size={19} aria-hidden />{openLabel(ready[0])}</button> :
      <>
        <strong>{t(!ready.length && giftWeeks.every(n => opened & giftBit(n)) ? "giftsCollected" : "giftTitle")}</strong>
        <div className={styles.shelf}>
          {giftWeeks.map(n => {
            const saved = !!(opened & giftBit(n));
            const locked = !saved && n > current;
            return <button type="button" key={n} data-gift={n} data-state={saved ? "saved" : locked ? "locked" : "ready"}
              disabled={locked || waiting} onClick={() => open(n)}
              aria-label={saved ? label(n) + " · " + rewards[seed][n][locale] : locked ? label(n) + " · " + t("giftLocked") : openLabel(n)}>
              <svg viewBox="-15 -14 30 28" shapeRendering="crispEdges" aria-hidden>
                {saved ? <g transform="translate(0 12) scale(1.55)"><Ornament seed={seed} week={n} /></g> : <Parcel />}
              </svg>
              <span>{locale === "ko" ? n + "주" : "W" + n}</span>
            </button>;
          })}
        </div>
        {ready.length > 0 && <small>{t("giftReady")}</small>}
      </>}
    {selected && <dialog className={styles.modal} onClose={e => { e.stopPropagation(); select(undefined); }} ref={modal} aria-labelledby={id} data-gift-dialog
      onCancel={e => e.stopPropagation()} onClick={e => { e.stopPropagation(); if (e.currentTarget === e.target) e.currentTarget.close(); }}>
      <div className={styles.contents} data-phase={phase} key={selected}>
        <header>
          <strong id={id}>{label(selected)} · {t("giftBox")}</strong>
          <button type="button" onClick={() => modal.current?.close()} aria-label={t("close")}><X size={20} aria-hidden /></button>
        </header>
        <div className={styles.scene}>
          <svg viewBox="-54 -38 108 61" shapeRendering="crispEdges" aria-hidden>
            <ellipse rx="19" ry="2.5" cy="17" fill="#643c4a" opacity=".2"/>
            {(phase === "saved" || phase === "reveal") && <>
              <g className={styles.burst} fill="#fff8c0">
                <path d="M-24-25h2v3h3v2h-3v3h-2v-3h-3v-2h3zm43-6h2v3h3v2h-3v3h-2v-3h-3v-2h3zm6 21h2v3h3v2h-3v3h-2v-3h-3v-2h3zm-56 6h2v2h-2zm14-28h2v2h-2z"/>
                <path fill="var(--bow)" d="M-30-14h3v2h-3zm60-6h2v3h-2zm-10 23h3v2h-3zm-41 2h2v2h-2Z"/>
              </g>
              <g className={styles.prize}>
                <g transform="translate(0 -2) scale(1.85)"><Ornament seed={seed} week={selected} /></g>
              </g>
            </>}
            {phase !== "saved" && <g transform="translate(0 6)"><Parcel /></g>}
          </svg>
        </div>
        <div className={styles.result} aria-live="polite" aria-atomic="true">
          {phase === "waiting" ? <p>{t("giftOpening")}</p> : phase === "error" ?
            <p role="alert">{t("giftFailed")}</p> : <>
              <strong>{rewards[seed][selected][locale]}</strong>
              <p>{t(phase === "saved" ? "giftKept" : "giftAdded")}</p>
              <EdenGarden count={count} seed={seed} opened={opened} arriving={phase === "reveal" ? selected : undefined} />
            </>}
        </div>
        <button className={styles.confirm} type="button" onClick={() => phase === "error" ? open(selected) : modal.current?.close()}>
          {t(phase === "error" ? "mxRetry" : "close")}
        </button>
      </div>
    </dialog>}
  </div>;
}
