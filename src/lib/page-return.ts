"use client";

import { useLayoutEffect, useState } from "react";

// Only an opaque key travels in history. Keep layout data in this document,
// never user content, input values or a snapshot of the DOM.
type Control = boolean | number | string;
type View = {
  y: number;
  width: number;
  range: number;
  panels: Map<string, Control>;
  horizontal: Map<string, number>;
  details: Map<string, boolean[]>;
};
let sequence = 0;
const views = new Map<string, View>();
const panels = new Map<string, { value: Control; restore: (value: Control) => void }>();

function currentView() {
  return views.get(history.state?.newavelyView);
}

// Register only UI choices (expanded flags, row keys and pagination limits).
// Callers with lazy content can restore through their normal authorized read.
export function usePageControl<T extends Control>(key: string, value: T, apply: (next: T) => void) {
  useLayoutEffect(() => {
    const control = { value, restore(next: Control) {
      if (typeof next === typeof value) apply(next as T);
    } };
    panels.set(key, control);
    return () => { if (panels.get(key) === control) panels.delete(key); };
  }, [key, value, apply]);
}

export function usePageChoice<T extends Control>(key: string, initial: T) {
  const [value, setValue] = useState(initial);
  usePageControl(key, value, setValue);
  return [value, setValue] as const;
}

export function usePageDisclosure(key: string, initial: boolean) {
  return usePageChoice<boolean>(key, initial);
}

function strips() {
  return document.querySelectorAll<HTMLElement>(".page-transition main [data-return-scroll]");
}

function range() {
  return Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
}

function disclosures() {
  const groups = new Map<string, HTMLDetailsElement[]>();
  for (const el of document.querySelectorAll<HTMLDetailsElement>(".page-transition main details")) {
    // Never reopen an editor, confirmation or a file viewer on return.
    if (el.closest("dialog, [role=dialog], [data-skip-return]")) continue;
    if (el.closest("form") && !el.matches(".audit-filter-options, .member-extra-filters, .prayer-template-controls")) continue;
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
  const horizontal = new Map<string, number>();
  for (const el of strips()) {
    if (el.scrollLeft > 0) horizontal.set(el.dataset.returnScroll!, el.scrollLeft);
  }
  const expanded = new Map<string, Control>();
  for (const [name, panel] of panels) expanded.set(name, panel.value);
  views.set(key, { y: window.scrollY, width: window.innerWidth, range: range(), panels: expanded, details, horizontal });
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
    // Restore only after the destination has committed its own controls.
    for (const [name, value] of pending) {
      const panel = panels.get(name);
      if (!panel) continue;
      pending.delete(name);
      if (panel.value !== value) panel.restore(value);
    }
    if (view.horizontal.size) for (const el of strips()) {
      const left = view.horizontal.get(el.dataset.returnScroll!);
      if (left !== undefined && el.clientWidth && el.scrollLeft !== left) {
        el.scrollTo({ left: Math.min(left, el.scrollWidth - el.clientWidth), behavior: "instant" });
      }
    }
    const max = range();
    const y = view.width === window.innerWidth || !view.range ? view.y : view.y / view.range * max;
    const top = Math.min(y, max);
    if (Math.abs(window.scrollY - top) > 0.5) window.scrollTo({ top, behavior: "instant" });
  };
  // Async lists and the mobile dock can grow after the browser clamps scrollY.
  const resize = new ResizeObserver(restore);
  resize.observe(document.body);
  // A group request can outlive the normal settling period. Its loading
  // marker disappears on success or error, even if body height is unchanged.
  let changes: MutationObserver | undefined;
  let finish: number | undefined;
  const frame = requestAnimationFrame(restore);
  const inputs = ["pointerdown", "touchstart", "wheel", "keydown", "click"];
  function interrupt() {
    manual = true;
    // A delayed disclosure can still mount after the user starts scrolling.
    if (!view?.details.size) stop();
  }
  const stop = () => {
    changes?.disconnect();
    resize.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(timer);
    clearTimeout(finish);
    window.removeEventListener("popstate", stop, true);
    for (const name of inputs) window.removeEventListener(name, interrupt, true);
  };
  const timer = window.setTimeout(() => {
    const page = document.querySelector(".page-transition");
    if (!page?.querySelector("[data-return-loading]")) return stop();
    changes = new MutationObserver(() => {
      if (page.querySelector("[data-return-loading]")) return;
      changes?.disconnect();
      restore();
      // Allow nested disclosures and the bottom dock to finish laying out.
      finish = window.setTimeout(stop, 1000);
    });
    changes.observe(page, { childList: true, subtree: true });
  }, 5000);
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
