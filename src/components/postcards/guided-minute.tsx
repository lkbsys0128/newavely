"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";
import { Pause, Play, RotateCcw } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import styles from "./daily-postcard.module.css";

const duration = 60;

export function GuidedMinute({ steps, visible }: { steps: [string, string, string]; visible: boolean }) {
  const { t } = useLanguage();
  const root = useRef<HTMLDivElement>(null);
  const [deadline, setDeadline] = useState<number | null>(null);
  const [milliseconds, setMilliseconds] = useState(duration * 1000);
  const running = deadline !== null;
  const remaining = Math.ceil(milliseconds / 1000);
  const finished = remaining === 0;
  const started = running || milliseconds < duration * 1000;

  function restart() {
    setMilliseconds(duration * 1000);
    setDeadline(performance.now() + duration * 1000);
  }

  function pause() {
    if (deadline !== null) setMilliseconds(Math.max(0, deadline - performance.now()));
    setDeadline(null);
  }

  const updateOnPause = useEffectEvent(pause);
  useEffect(() => {
    if (deadline === null) return;
    const modal = root.current?.closest("dialog");
    if (!visible || document.hidden || !modal?.open) {
      updateOnPause();
      return;
    }
    // Use the deadline to avoid drift and keep partial seconds across pauses.
    let tick: number;
    function update(end: number) {
      const left = Math.max(0, end - performance.now());
      setMilliseconds(left);
      if (left === 0) setDeadline(null);
      else tick = window.setTimeout(() => update(end), left % 1000 || 1000);
    }
    tick = window.setTimeout(() => update(deadline), Math.max(0, deadline - performance.now()) % 1000);
    const stop = () => { window.clearTimeout(tick); updateOnPause(); };
    const hide = () => { if (document.hidden) stop(); };
    modal?.addEventListener("close", stop);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.clearTimeout(tick);
      modal?.removeEventListener("close", stop);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [deadline, visible]);

  const elapsed = duration - remaining;
  const step = Math.floor(elapsed / 20);
  return <div className={styles.minute} ref={root} hidden={!visible} data-minute>
    <div aria-live="polite" aria-atomic="true">
      {started && <p>{finished ? t("homePostcardEnd") : steps[step]}</p>}
    </div>
    {started && <div className={styles.track} aria-hidden>
      {steps.map((_, index) => <span key={index}>
        <i style={{ width: Math.min(100, Math.max(0, (elapsed - 20 * index) * 5)) + "%" }} />
      </span>)}
    </div>}
    <div className={styles.controls}>
      <button type="button" data-minute-toggle onClick={() => {
        if (running) pause();
        else if (finished) restart();
        else setDeadline(performance.now() + milliseconds);
      }}>
        {running ? <Pause size={17} aria-hidden /> : <Play size={17} aria-hidden />}
        {t(running ? "homePostcardPause" : finished ? "homePostcardRestart" :
          started ? "homePostcardResume" : "homePostcardStart")}
      </button>
      {started && !finished && <button type="button" aria-label={t("homePostcardRestart")}
        onClick={restart}>
        <RotateCcw size={17} aria-hidden />
      </button>}
      <span role="timer">{remaining === 60 ? "1:00" : "0:" + String(remaining).padStart(2, "0")}</span>
    </div>
  </div>;
}
