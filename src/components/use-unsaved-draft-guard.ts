"use client";

import { useLayoutEffect } from "react";
import { holdPwaUpdate } from "@/lib/pwa-update";

declare global {
  interface Window {
    __newavelyDraftPopstate?: (event: PopStateEvent) => void;
  }
}

function page(url: URL) {
  return url.origin + url.pathname + url.search;
}

// Only keep a warning string and a PWA lock, never the editor's private contents.
// Nested editors share a single capture listener and therefore a single prompt.
const warnings = new Map<symbol, string>();
let detach: (() => void) | undefined;

function watchDraftNavigation() {
  let current = new URL(window.location.href);
  let state = window.history.state;
  const confirmLeave = () => {
    const message = [...warnings.values()].at(-1);
    return message === undefined || window.confirm(message);
  };
  const unload = (event: BeforeUnloadEvent) => {
    if (!warnings.size) return;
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
    if (!warnings.size || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    const link = event.target instanceof Element ? event.target.closest<HTMLAnchorElement>("a[href]") : null;
    if (!link || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
    // The bulletin's explicit save-and-continue action handles its own decision.
    if (link.dataset.draftNavigation === "save") return;
    const target = new URL(link.href, current);
    // Native full-document/external navigation is covered by beforeunload.
    if (target.origin !== current.origin || page(target) === page(current)) return;
    if (!confirmLeave()) {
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
    if (!confirmLeave()) {
      // Restore the current entry before the App Router processes popstate.
      event.stopImmediatePropagation();
      window.history.pushState(state, "", current.href);
    }
  };
  window.addEventListener("beforeunload", unload);
  window.addEventListener("hashchange", rememberHash);
  window.__newavelyDraftPopstate = traverse;
  document.addEventListener("click", click, true);
  return () => {
    window.removeEventListener("beforeunload", unload);
    window.removeEventListener("hashchange", rememberHash);
    if (window.__newavelyDraftPopstate === traverse) delete window.__newavelyDraftPopstate;
    document.removeEventListener("click", click, true);
  };
}

// Same-page hash/tab navigation retains the workspace. Explicit in-place discard,
// save-and-continue and programmatic navigation decisions stay with the editor.
export function useUnsavedDraftGuard(dirty: boolean, message: string) {
  useLayoutEffect(() => {
    if (!dirty) return;
    const id = Symbol();
    warnings.set(id, message);
    detach ??= watchDraftNavigation();
    const releasePwa = holdPwaUpdate();
    return () => {
      warnings.delete(id);
      if (!warnings.size) {
        detach?.();
        detach = undefined;
      }
      releasePwa();
    };
  }, [dirty, message]);
}
