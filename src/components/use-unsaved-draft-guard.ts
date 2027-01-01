"use client";

import { useEffect } from "react";
import { holdPwaUpdate } from "@/lib/pwa-update";

function page(url: URL) {
  return url.origin + url.pathname + url.search;
}

// Protect in-memory drafts without keeping their contents in browser storage.
// Same-page hash/tab navigation is safe for the retained workspace.
export function useUnsavedDraftGuard(dirty: boolean, message: string) {
  useEffect(() => {
    if (!dirty) return;
    const releasePwa = holdPwaUpdate();
    let current = new URL(window.location.href);
    let state = window.history.state;

    const unload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const rememberHash = () => {
      const next = new URL(window.location.href);
      if (page(next) === page(current)) {
        current = next;
        state = window.history.state;
      }
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
      if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const target = new URL(link.href, current);
      // Full-document/external navigation is handled by beforeunload.
      if (target.origin !== current.origin || page(target) === page(current)) return;
      if (!window.confirm(message)) {
        event.preventDefault();
        event.stopImmediatePropagation();
      }
    };
    const traverse = (event: PopStateEvent) => {
      const next = new URL(window.location.href);
      if (page(next) === page(current)) {
        rememberHash();
        return;
      }
      if (!window.confirm(message)) {
        // A same-document history traversal has already changed the address.
        // Restore the current entry before the App Router processes popstate.
        event.stopImmediatePropagation();
        window.history.pushState(state, "", current.href);
      }
    };
    window.addEventListener("beforeunload", unload);
    window.addEventListener("hashchange", rememberHash);
    window.addEventListener("popstate", traverse, true);
    document.addEventListener("click", click, true);
    return () => {
      releasePwa();
      window.removeEventListener("beforeunload", unload);
      window.removeEventListener("hashchange", rememberHash);
      window.removeEventListener("popstate", traverse, true);
      document.removeEventListener("click", click, true);
    };
  }, [dirty, message]);
}
