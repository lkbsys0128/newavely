"use client";

import { useEffect, useRef } from "react";
import css from "./list-empty-state.module.css";

export function ListEmptyState({ message, action, onReset, inline = false }: {
  message: string;
  inline?: boolean;
  action?: string;
  onReset?: () => void;
}) {
  const notice = useRef<HTMLParagraphElement>(null);
  useEffect(() => {
    if (!inline || !matchMedia("(max-width: 480px)").matches) return;
    // Some editors and dialogs cover the last lines even inside the viewport.
    // Check only when the notice appears, never on each keystroke.
    const frame = requestAnimationFrame(() => {
      const node = notice.current;
      if (!node) return;
      const box = node.getBoundingClientRect();
      const viewport = window.visualViewport;
      const bottom = viewport ? viewport.offsetTop + viewport.height : window.innerHeight;
      if (!box.height || box.top > bottom + 80 || box.bottom < 0) return;
      const hit = document.elementFromPoint(box.left + box.width / 2, box.bottom - 2);
      // Decorative scenery ignores pointer events, so hit testing alone misses it.
      const reserve = parseFloat(getComputedStyle(node).scrollMarginBottom) || 0;
      if (box.bottom > Math.min(bottom, window.innerHeight - reserve) || !node.contains(hit)) {
        node.scrollIntoView({ block: "center", inline: "nearest" });
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [inline, message]);

  return <div className={css.state} data-inline-search={inline || undefined}>
    <p ref={notice} role="status">{message}</p>
    {action && onReset && <button type="button" className={css.reset} onClick={onReset}>{action}</button>}
  </div>;
}
