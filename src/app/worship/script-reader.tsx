"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { BookOpen, Copy, Minus, Pause, Play, Plus, RotateCcw, X } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import { isItem, splitScript } from "@/lib/worship-mc";
import css from "./worship.module.css";
import styles from "./reader.module.css";

export function CopyScript({ text, onCopy, labelled }: { text: string; labelled?: boolean; onCopy?: () => void }) {
  const { t } = useLanguage();
  const [status, setStatus] = useState<MessageKey>();

  async function copy() {
    onCopy?.();
    try {
      await navigator.clipboard.writeText(text);
      setStatus("mcCopied");
    } catch {
      setStatus("wwError");
    }
  }

  return <>
    <button type="button" className={labelled ? css.hostAction : css.icon} title={t("mcCopy")} aria-label={t("mcCopy")} onClick={copy}>
      <Copy size={18} aria-hidden />{labelled && t("mcCopy")}
    </button>
    {status && <small role="status">{t(status)}</small>}
  </>;
}

type Playback = "ready" | "playing" | "paused" | "finished";

type ReaderProps = { text: string; day: string; rehearsal?: boolean };

export function ScriptReader({ text, day, rehearsal }: ReaderProps) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);

  return <>
    <button type="button" className={css.generate} onClick={() => setOpen(true)}>
      <BookOpen size={18} aria-hidden />{t(rehearsal ? "mcRehearse" : "mcRead")}
    </button>
    {open && <ReaderDialog text={text} day={day} rehearsal={rehearsal} dismiss={() => setOpen(false)} />}
  </>;
}

function ReaderDialog({ text, day, rehearsal, dismiss }: ReaderProps & { dismiss: () => void }) {
  const { t, locale } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const page = useRef<HTMLElement>(null);
  const [size, setSize] = useState(24);
  const [phase, setPhase] = useState<"start" | "end">("start");
  const [speed, setSpeed] = useState(1);
  const [playback, setPlayback] = useState<Playback>("ready");
  const playing = playback === "playing";
  const sections = useMemo(() => splitScript(text), [text]);

  useEffect(() => {
    const root = document.documentElement;
    const previous = root.style.overflow;
    const modal = dialog.current;
    if (modal && !modal.open) modal.showModal();
    root.style.overflow = "hidden";
    return () => { root.style.overflow = previous; };
  }, []);

  useEffect(() => {
    const view = page.current;
    const modal = dialog.current;
    if (!playing || !view || !modal) return;

    // Keep fractional progress between frames. Reading rounded scrollTop on each
    // tick can stall slow speeds on high-refresh displays.
    let position = view.scrollTop;
    let previous: number | undefined;
    let frame: number;
    function suspend() {
      cancelAnimationFrame(frame);
      setPlayback("paused");
    }
    const step = (now: number) => {
      if (!modal.open || document.hidden) return suspend();
      const elapsed = Math.min(100, now - (previous ?? now));
      previous = now;
      position += elapsed * size * speed / 1000;
      const end = Math.max(0, view.scrollHeight - view.clientHeight);
      view.scrollTop = Math.min(position, end);
      if (position >= end) {
        setPlayback("finished");
        return;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    document.addEventListener("visibilitychange", suspend);
    window.addEventListener("blur", suspend);
    window.addEventListener("pagehide", suspend);
    return () => {
      cancelAnimationFrame(frame);
      document.removeEventListener("visibilitychange", suspend);
      window.removeEventListener("blur", suspend);
      window.removeEventListener("pagehide", suspend);
    };
  }, [playing, size, speed]);

  function pause() {
    if (playing) setPlayback("paused");
  }

  function restart() {
    setPlayback("ready");
    if (page.current) page.current.scrollTop = 0;
  }

  function toggle() {
    const view = page.current;
    if (!view) return;
    if (playing) return pause();
    if (view.scrollHeight <= view.clientHeight) return setPlayback("finished");
    if (view.scrollTop >= view.scrollHeight - view.clientHeight - 1) view.scrollTop = 0;
    setPlayback("playing");
  }

  function resize(by: number) {
    pause();
    setSize(current => Math.max(18, Math.min(40, current + by)));
  }

  return (
    <dialog ref={dialog} lang={locale} className={css.reader} aria-label={t(rehearsal ? "mcRehearse" : "mcRead")}
      onClose={dismiss} onCancel={pause}
      onClick={event => { if (event.target === event.currentTarget) event.currentTarget.close(); }}>
      <div className={styles.frame}>
        <header>
          <div className={styles.bar}>
            <div className={styles.caption}>
              <time dateTime={day}>{day}</time>
              {rehearsal && <strong>{t("mcRehearse")}</strong>}
            </div>
            <CopyScript text={text} onCopy={pause} />
            <button type="button" className={css.icon} disabled={size <= 18}
              aria-label={t("mcSmaller")} title={t("mcSmaller")} onClick={() => resize(-2)}>
              <Minus size={18} aria-hidden />
            </button>
            <span className={styles.size}>{size}</span>
            <button type="button" className={css.icon} disabled={size >= 40}
              aria-label={t("mcLarger")} title={t("mcLarger")} onClick={() => resize(2)}>
              <Plus size={18} aria-hidden />
            </button>
            <button type="button" className={css.icon} aria-label={t("mcReaderClose")} title={t("mcReaderClose")}
              onClick={() => dialog.current?.close()}><X size={20} aria-hidden /></button>
          </div>
          {sections.end.length > 0 && <div className={css.options}>
            {(["start", "end"] as const).map(key =>
              <button key={key} type="button" aria-pressed={phase === key} onClick={() => {
                restart();
                setPhase(key);
              }}>{t(key === "start" ? "mcStart" : "mcEnd")}</button>
            )}
          </div>}
        </header>
        <article ref={page} tabIndex={0} lang="ko" className={styles.page} style={{ fontSize: size }}
          onPointerDown={pause} onWheel={pause}
          onScroll={playback === "finished" ? event => {
            const view = event.currentTarget;
            if (view.scrollTop + view.clientHeight < view.scrollHeight - 1) setPlayback("paused");
          } : undefined}
          onKeyDown={event => {
            if (event.key === " ") {
              event.preventDefault();
              if (!event.repeat) toggle();
            } else pause();
          }}>
          <Blocks blocks={sections[phase]}/>
        </article>
        <footer className={styles.footer}>
          <div className={styles.transport}>
            <button type="button" className={css.icon} onClick={restart}
              title={t("mcRestart")} aria-label={t("mcRestart")}><RotateCcw size={19} aria-hidden /></button>
            <button type="button" className={styles.play} onClick={toggle}>
              {playing ? <Pause size={19} aria-hidden /> : <Play size={19} aria-hidden />}
              {t(playing ? "mcPause" : playback === "paused" ? "mcResume" : "mcAutoScroll")}
            </button>
            <select value={speed} onChange={event => setSpeed(Number(event.target.value))}
              title={t("mcSpeed")} aria-label={t("mcSpeed")}>
              {[0.5, 0.75, 1, 1.25, 1.5, 2].map(rate => <option key={rate} value={rate}>{rate}×</option>)}
            </select>
          </div>
          <small role="status">{t(playback === "finished" ? "mcReadEnd" : "mcReaderTip")}</small>
        </footer>
      </div>
    </dialog>
  );
}

function Blocks({blocks}:{blocks:string[]}) {
  return <>{blocks.map((block, i) => <section key={i}>
            {block.split("\n").map((line, j) => j === 0 && isItem(block)
              ? <strong key={j}>{line}</strong>
              : <p key={j} className={/^\[.+\]$/.test(line) ? css.cue : undefined}>{line}</p>)}
          </section>)}</>;
}

export function ScriptText({text}:{text:string}) {
  const {t}=useLanguage();
  const sections=useMemo(()=>splitScript(text),[text]);
  return <article className={css.transcript} lang="ko">
    {(["start","end"] as const).map(phase=>sections[phase].length>0 &&
      <div key={phase}>
        <h2>{t(phase==="start"?"mcStart":"mcEnd")}</h2>
        <Blocks blocks={sections[phase]}/>
      </div>)}
  </article>;
}
