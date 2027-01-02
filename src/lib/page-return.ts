"use client";

import { useLayoutEffect, useState } from "react";

// Only an opaque key travels in history. Keep layout data in this document,
// never user content, input values or a snapshot of the DOM.
type View = {
  y: number;
  width: number;
  range: number;
  panels: Map<string, boolean>;
  details: Map<string, boolean[]>;
};
let sequence = 0;
const views = new Map<string, View>();
const panels = new Map<string, { open: boolean; restore: (open: boolean) => void }>();

function currentView() {
  return views.get(history.state?.newavelyView);
}

export function usePageDisclosure(key: string, initial: boolean) {
  const [open, setOpen] = useState(initial);
  useLayoutEffect(() => {
    panels.set(key, { open, restore: setOpen });
    return () => { panels.delete(key); };
  }, [key, open]);
  return [open, setOpen] as const;
}

function range() {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

function disclosures() {
  const groups = new Map<string, HTMLDetailsElement[]>();
  for (const el of document.querySelectorAll<HTMLDetailsElement>(".page-transition main details")) {
    // Never reopen an editor, confirmation or a file viewer on return.
    if (el.closest("dialog, [role=dialog], [data-skip-return]")) continue;
    if (el.closest("form") && !el.matches(".audit-filter-options, .member-extra-filters")) continue;
    const key = el.classList[0] || "details";
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key)!.push(el);
  }
  return groups;
}

export function rememberPage() {
  const key = performance.timeOrigin + "-" + ++sequence;
  const details = new Map<string, boolean[]>();
  for (const [name, items] of disclosures()) details.set(name, items.map(item => item.open));
  const expanded = new Map<string, boolean>();
  for (const [name, panel] of panels) expanded.set(name, panel.open);
  views.set(key, { y: window.scrollY, width: window.innerWidth, range: range(), panels: expanded, details });
  if (views.size > 50) views.delete(views.keys().next().value!);
  try {
    history.replaceState({ ...history.state, newavelyView: key }, "");
  } catch {
    // WebKit can rate-limit history writes. Navigation must still work.
    views.delete(key);
  }
}

function followLink(event: MouseEvent) {
  if (event.button || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
      !(event.target instanceof Element)) return;
  const link = event.target.closest<HTMLAnchorElement>("a[href]");
  if (!link || link.origin !== location.origin || link.target && link.target !== "_self" ||
      link.hasAttribute("download") || link.href === location.href) return;
  rememberPage();
}

function restorePage() {
  const view = currentView();
  // The recent notes list has its own anchor-based restoration.
  if (!view || history.state?.recordsReturn) return;
  let manual = false;
  const pending = new Map(view.panels);
  const applied = new WeakSet<HTMLDetailsElement>();
  const restore = () => {
    if (currentView() !== view) return;
    // Restore only after the destination has committed its own controls.
    if (!manual) for (const [name, open] of pending) {
      const panel = panels.get(name);
      if (!panel) continue;
      pending.delete(name);
      if (panel.open !== open) panel.restore(open);
    }
    if (view.details.size) {
      for (const [name, items] of disclosures()) {
        const saved = view.details.get(name);
        if (saved?.length !== items.length) continue;
        items.forEach((el, index) => {
          if (applied.has(el)) return;
          applied.add(el);
          if (el.open !== saved[index]) el.open = saved[index];
        });
      }
    }
    if (manual) return;
    const max = range();
    const y = view.width === window.innerWidth || !view.range ? view.y : view.y / view.range * max;
    const top = Math.min(y, max);
    if (Math.abs(window.scrollY - top) > 0.5) window.scrollTo({ top, behavior: "instant" });
  };
  // Async lists and the mobile dock can grow after the browser clamps scrollY.
  const resize = new ResizeObserver(restore);
  resize.observe(document.body);
  const frame = requestAnimationFrame(restore);
  const inputs = ["pointerdown", "touchstart", "wheel", "keydown", "click"];
  function interrupt() {
    manual = true;
    // A delayed disclosure can still mount after the user starts scrolling.
    if (!view?.details.size) stop();
  }
  const stop = () => {
    resize.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    window.removeEventListener("popstate", stop, true);
    for (const name of inputs) window.removeEventListener(name, interrupt, true);
  };
  const timer = window.setTimeout(stop, 5000);
  window.addEventListener("popstate", stop, true);
  for (const name of inputs) window.addEventListener(name, interrupt, { passive: true, capture: true });
  restore();
  return stop;
}

export function usePageReturn(path: string, search: string) {
  useLayoutEffect(() => {
    let stop = restorePage();
    // A page tab may use only a fragment, without remounting the route.
    const href = location.pathname + location.search;
    function onPop() {
      if (href === location.pathname + location.search) {
        stop?.();
        stop = restorePage();
      }
    }
    document.addEventListener("click", followLink, true);
    window.addEventListener("popstate", onPop, true);
    return () => {
      stop?.();
      document.removeEventListener("click", followLink, true);
      window.removeEventListener("popstate", onPop, true);
    };
  }, [path, search]);
}
