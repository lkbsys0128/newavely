import { ChevronDown, ChevronUp, LocateFixed } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/components/language-provider";
import { formatClockTime } from "@/lib/clock-time";
import { cueFocusKey, type worshipCues } from "@/lib/worship-cue";
import css from "./cue.module.css";

export function MyCueNavigation({ items }: { items: ReturnType<typeof worshipCues> }) {
  const { t, locale } = useLanguage();
  const bar = useRef<HTMLElement>(null);
  const jumpedTo = useRef<number | null>(null);
  const [target, setTarget] = useState<string>();
  const index = Math.max(0, items.findIndex(item => item.id === target));
  const current = items[index];
  const title = current.label || t(current.title);

  function visit(position: number) {
    const item = items[position];
    const nav = bar.current;
    const row = item && document.getElementById("worship-" + cueFocusKey(item));
    if (!row || !nav) return;
    const offset = parseFloat(getComputedStyle(nav).top) + nav.offsetHeight;
    window.scrollBy({ top: row.getBoundingClientRect().top - offset, behavior: "instant" });
    // Several rows may share the same maximum scroll position at the end.
    jumpedTo.current = window.scrollY;
    setTarget(item.id);
  }

  useEffect(() => {
    const rows = items.map(item => document.getElementById("worship-" + cueFocusKey(item)));
    let frame = 0;
    function sync() {
      frame = 0;
      if (!bar.current || window.scrollY === jumpedTo.current) return;
      jumpedTo.current = null;
      const edge = bar.current.getBoundingClientRect().bottom + 12;
      const end = window.scrollY > 0 && window.scrollY + window.innerHeight >= document.documentElement.scrollHeight - 1;
      // Android Chrome 91 lacks Array.prototype.findLastIndex.
      const limit = end ? window.innerHeight : edge;
      for (let i = rows.length - 1; i > 0; i--) {
        const row = rows[i];
        if (row && row.getBoundingClientRect().top <= limit) {
          setTarget(items[i].id);
          return;
        }
      }
      setTarget(items[0].id);
    }
    function schedule() {
      if (!frame) frame = requestAnimationFrame(sync);
    }
    schedule();
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
    };
  }, [items]);

  return <nav ref={bar} className={css.mineNav} aria-label={t("cueMine")}>
    <button type="button" className={css.mineCurrent} onClick={() => visit(index)}
      aria-label={t("cueJumpTo").replace("{item}", title)}>
      <LocateFixed size={18} aria-hidden />
      <span aria-live="polite" aria-atomic="true">
        <small>
          <span>{t("cueMine")} {index + 1} / {items.length}</span>
          <time dateTime={current.start}>{formatClockTime(current.start, locale, "cue")}</time>
        </small>
        <strong>{title}</strong>
      </span>
    </button>
    <button type="button" disabled={index === 0} aria-label={t("cuePreviewPrev")} onClick={() => visit(index - 1)}>
      <ChevronUp size={19} aria-hidden /><span>{t("cuePrevious")}</span>
    </button>
    <button type="button" disabled={index === items.length - 1} aria-label={t("cuePreviewNext")} onClick={() => visit(index + 1)}>
      <ChevronDown size={19} aria-hidden /><span>{t("cueNext")}</span>
    </button>
  </nav>;
}
