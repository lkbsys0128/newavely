import { useLayoutEffect, useRef, type MouseEvent } from "react";

type Position = { scroll: number; height: number; width: number; top: number };

// Keep only layout measurements on the originating history entry.
export function rememberRecords(event: MouseEvent<HTMLElement>) {
  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      !(event.target instanceof Element) || !event.target.closest("a[href]")) return;
  const nav = event.currentTarget;
  const list = nav.parentElement?.querySelector(".mx-recent-list");
  if (!list) return;
  const position: Position = {
    scroll: window.scrollY, height: list.getBoundingClientRect().height,
    width: window.innerWidth, top: nav.getBoundingClientRect().top,
  };
  history.replaceState({ ...history.state, recordsReturn: position }, "");
}

export function useRecordsReturn(recent: boolean, loading: boolean) {
  const list = useRef<HTMLDivElement>(null);
  const cancelled = useRef(false);
  useLayoutEffect(() => {
    const el = list.current;
    const saved: Position | undefined = history.state?.recordsReturn;
    if (!recent || !el || !saved || saved.width !== window.innerWidth) return;

    // Reserve the previous space before paint, while the private read is pending.
    if (loading) el.style.minHeight = saved.height + "px";
    const stop = () => { cancelled.current = true; };
    const inputs = ["touchstart", "wheel", "keydown", "pointerdown"];
    for (const input of inputs) window.addEventListener(input, stop, { passive: true });
    const removeListeners = () => {
      for (const input of inputs) window.removeEventListener(input, stop);
    };
    const restore = () => {
      if (cancelled.current || saved.width !== window.innerWidth) return;
      const nav = el.parentElement?.querySelector(".mx-record-links");
      const top = loading || !nav ? saved.scroll : window.scrollY + nav.getBoundingClientRect().top - saved.top;
      window.scrollTo({ top, behavior: "instant" });
    };
    // Returning from profile can mount the bottom dock after the first scroll.
    // Retry when the available scroll range grows, only until the list settles.
    const resize = loading ? new ResizeObserver(restore) : null;
    resize?.observe(document.body);
    restore();
    // The browser can restore its own scroll after the route commits.
    const frame = requestAnimationFrame(() => {
      restore();
      if (loading) return;
      removeListeners();
      if (history.state?.recordsReturn) {
        const state = { ...history.state };
        delete state.recordsReturn;
        history.replaceState(state, "");
      }
    });
    return () => {
      resize?.disconnect();
      cancelAnimationFrame(frame);
      el.style.minHeight = "";
      removeListeners();
    };
  }, [recent, loading]);
  return list;
}
