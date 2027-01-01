"use client";

import { useEffect, type RefObject } from "react";

// Floating contextual help may yield to reading while the primary navigation stays visible.
export function useScrollVisibility(ref: RefObject<HTMLElement | null>, route: string, query = "all") {
  useEffect(() => {
    const control = ref.current;
    if (!control) return;
    const media = window.matchMedia(query);
    // Ignore rubber-band scrolling beyond either end of the document.
    const position = () => {
      const root = document.documentElement;
      return Math.max(0, Math.min(window.scrollY, root.scrollHeight - root.clientHeight));
    };
    let anchor = 0;
    let hidden = false;
    function show() {
      hidden = false;
      anchor = position();
      control?.removeAttribute("data-scroll-hidden");
    }
    function scroll() {
      const y = position();
      // Measure cumulative travel from the last reversal, not per-event deltas.
      if (hidden) {
        anchor = Math.max(anchor, y);
        if (y <= 8 || anchor - y >= 10) show();
      } else {
        anchor = Math.min(anchor, y);
        if (y - anchor < 32 || !control?.offsetHeight || control.matches(":focus-visible") || control.querySelector(":focus-visible")) return;
        hidden = true;
        anchor = y;
        control.setAttribute("data-scroll-hidden", "");
      }
    }
    function configure() {
      window.removeEventListener("scroll", scroll);
      show();
      if (media.matches) window.addEventListener("scroll", scroll, { passive: true });
    }
    configure();
    media.addEventListener("change", configure);
    window.addEventListener("pageshow", show);
    window.addEventListener("newavely:keyboard-closed", show);
    control.addEventListener("focusin", show);
    return () => {
      media.removeEventListener("change", configure);
      window.removeEventListener("scroll", scroll);
      window.removeEventListener("pageshow", show);
      window.removeEventListener("newavely:keyboard-closed", show);
      control.removeEventListener("focusin", show);
    };
  }, [ref, route, query]);
}
