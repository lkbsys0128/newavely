"use client";

import { useLayoutEffect, useRef, type ReactNode } from "react";
import { tabDragOffset, tabSlideDirection, tabSwipeTarget } from "@/lib/tab-transition";
import styles from "./tab-transition.module.css";

const interactive = "a,button,input,select,textarea,label,summary,[contenteditable]:not([contenteditable=false]),[role=button],[role=slider],[role=dialog],[draggable=true],[data-no-tab-swipe]";

function blocksSwipe(target: Element, root: HTMLElement) {
  if (target.closest(interactive) || target.closest("[data-tab-transition]") !== root) return true;
  for (let node: Element | null = target; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}

type Gesture = {
  x: number; y: number; time: number; identifier: number;
  width: number; offset: number; locked: boolean;
};

export function TabTransition({ active, ids, onChange, disabled = false, children, spaced = false }: {
  active: string;
  ids: string[];
  onChange: (id: string) => void;
  disabled?: boolean;
  children: ReactNode;
  spaced?: boolean;
}) {
  const root = useRef<HTMLDivElement>(null);
  const previous = useRef(active);
  const change = useRef(onChange);
  const released = useRef<{ target: string; offset: number; width: number } | null>(null);
  const order = ids.join("\u0000");

  useLayoutEffect(() => { change.current = onChange; });

  useLayoutEffect(() => {
    const container = root.current;
    const element = container?.firstElementChild as HTMLElement | null;
    if (!container || !element) return;
    const tabs = order.split("\u0000");
    const direction = tabSlideDirection(tabs, previous.current, active);
    previous.current = active;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    let gesture: Gesture | null = null;
    let animation: Animation | null = null;
    let frame: number | null = null;

    function reset() {
      if (frame !== null) cancelAnimationFrame(frame);
      frame = null;
      animation?.cancel();
      animation = null;
      element!.style.transform = "";
      delete container!.dataset.animating;
      delete container!.dataset.dragging;
    }

    function settle(from: number, opacity = 1, duration = 180) {
      reset();
      if (!from || motion.matches || !element!.animate) return;
      container!.dataset.animating = "true";
      animation = element!.animate([
        { transform: `translateX(${from}px)`, opacity },
        { transform: "translateX(0)", opacity: 1 },
      ], { duration, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" });
      animation.onfinish = () => { animation = null; delete container!.dataset.animating; };
    }

    const release = released.current;
    released.current = null;
    if (direction) {
      const fromDrag = release?.target === active;
      settle(fromDrag ? direction * release.width + release.offset : direction * 16, fromDrag ? 1 : 0.65);
    }

    function cancel() {
      const offset = gesture?.offset ?? 0;
      gesture = null;
      settle(offset, 1, 160);
    }

    function start(event: TouchEvent) {
      if (gesture) cancel();
      const touch = event.touches[0];
      if (disabled || tabs.length < 2 || !tabs.includes(active) || event.touches.length !== 1 || !touch || !(event.target instanceof Element)) return;
      if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24 || blocksSwipe(event.target, container!)) return;
      if (document.activeElement?.matches("input,select,textarea,[contenteditable=true]") || window.getSelection()?.toString()) return;
      reset();
      gesture = { x: touch.clientX, y: touch.clientY, time: performance.now(), identifier: touch.identifier, width: container!.clientWidth, offset: 0, locked: false };
    }

    function move(event: TouchEvent) {
      const touch = event.touches[0];
      if (!gesture || !touch) return;
      if (event.touches.length !== 1 || touch.identifier !== gesture.identifier || !event.cancelable || window.getSelection()?.toString()) { cancel(); return; }
      const dx = touch.clientX - gesture.x;
      const dy = touch.clientY - gesture.y;
      if (!gesture.locked) {
        if (Math.abs(dy) > 12 && Math.abs(dy) > Math.abs(dx)) { cancel(); return; }
        if (Math.abs(dx) < 10 || Math.abs(dx) < Math.abs(dy) * 1.8) return;
        gesture.locked = true;
      }
      // Capture only a deliberate horizontal drag; native vertical scrolling remains untouched.
      event.preventDefault();
      gesture.offset = tabDragOffset(tabs, active, dx, gesture.width);
      if (motion.matches || frame !== null) return;
      frame = requestAnimationFrame(() => {
        frame = null;
        if (!gesture) return;
        container!.dataset.dragging = "true";
        element!.style.transform = `translateX(${gesture.offset}px)`;
      });
    }

    function end(event: TouchEvent) {
      const current = gesture;
      const touch = event.changedTouches[0];
      if (!current || !touch) return;
      if (event.touches.length || touch.identifier !== current.identifier || window.getSelection()?.toString()) { cancel(); return; }
      const next = tabSwipeTarget(tabs, active, touch.clientX - current.x, touch.clientY - current.y, performance.now() - current.time, current.width);
      if (!next) { cancel(); return; }
      gesture = null;
      released.current = { target: next, offset: current.offset, width: current.width };
      reset();
      change.current(next);
    }

    function stopMotion() { gesture = null; reset(); }
    container.addEventListener("touchstart", start, { passive: true });
    container.addEventListener("touchmove", move, { passive: false });
    container.addEventListener("touchend", end, { passive: true });
    container.addEventListener("touchcancel", cancel, { passive: true });
    motion.addEventListener("change", stopMotion);
    return () => {
      reset();
      container.removeEventListener("touchstart", start);
      container.removeEventListener("touchmove", move);
      container.removeEventListener("touchend", end);
      container.removeEventListener("touchcancel", cancel);
      motion.removeEventListener("change", stopMotion);
    };
  }, [active, order, disabled]);

  return <div ref={root} data-tab-transition="" className={styles.surface}><div className={`${styles.content}${spaced ? ` ${styles.spaced}` : ""}`}>{children}</div></div>;
}
