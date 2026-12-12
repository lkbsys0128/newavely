"use client";

import { useLayoutEffect, useRef, type ReactNode, type TouchEvent } from "react";
import { tabSlideDirection, tabSwipeTarget } from "@/lib/tab-transition";
import styles from "./tab-transition.module.css";

const interactive = "a,button,input,select,textarea,label,summary,[contenteditable]:not([contenteditable=false]),[role=button],[role=slider],[role=dialog],[draggable=true],[data-no-tab-swipe]";

function blocksSwipe(target: Element, root: HTMLElement) {
  if (target.closest(interactive) || target.closest("[data-tab-transition]") !== root) return true;
  for (let node: Element | null = target; node && node !== root; node = node.parentElement) {
    if (node.scrollWidth > node.clientWidth + 2 && /auto|scroll/.test(getComputedStyle(node).overflowX)) return true;
  }
  return false;
}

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
  const gesture = useRef<{ x: number; y: number; time: number; active: string; identifier: number } | null>(null);
  const order = ids.join("\u0000");

  useLayoutEffect(() => {
    const direction = tabSlideDirection(order.split("\u0000"), previous.current, active);
    previous.current = active;
    gesture.current = null;
    const container = root.current;
    const element = container?.firstElementChild;
    const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
    if (!direction || !container || !element?.animate || motion.matches) return;
    container.dataset.animating = "true";
    const animation = element.animate([
      { transform: `translateX(${direction * 16}px)`, opacity: 0.65 },
      { transform: "translateX(0)", opacity: 1 },
    ], { duration: 180, easing: "cubic-bezier(0.2, 0.7, 0.3, 1)" });
    const stop = () => { animation.cancel(); delete container.dataset.animating; };
    animation.onfinish = () => { delete container.dataset.animating; };
    motion.addEventListener("change", stop);
    return () => { stop(); motion.removeEventListener("change", stop); };
  }, [active, order]);

  function start(event: TouchEvent<HTMLDivElement>) {
    gesture.current = null;
    const touch = event.touches[0];
    if (disabled || event.touches.length !== 1 || !touch || !(event.target instanceof Element)) return;
    if (touch.clientX < 24 || touch.clientX > window.innerWidth - 24 || blocksSwipe(event.target, event.currentTarget)) return;
    if (document.activeElement?.matches("input,select,textarea,[contenteditable=true]") || window.getSelection()?.toString()) return;
    gesture.current = { x: touch.clientX, y: touch.clientY, time: performance.now(), active, identifier: touch.identifier };
  }

  function move(event: TouchEvent<HTMLDivElement>) {
    const start = gesture.current;
    const touch = event.touches[0];
    if (!start || !touch) return;
    if (event.touches.length !== 1 || touch.identifier !== start.identifier || (Math.abs(touch.clientY - start.y) > 12 && Math.abs(touch.clientY - start.y) > Math.abs(touch.clientX - start.x))) gesture.current = null;
  }

  function end(event: TouchEvent<HTMLDivElement>) {
    const start = gesture.current;
    gesture.current = null;
    const touch = event.changedTouches[0];
    if (!start || !touch || disabled || event.touches.length || touch.identifier !== start.identifier || active !== start.active || window.getSelection()?.toString()) return;
    const next = tabSwipeTarget(ids, active, touch.clientX - start.x, touch.clientY - start.y, performance.now() - start.time);
    if (next) onChange(next);
  }

  return <div ref={root} data-tab-transition="" className={styles.surface} onTouchStart={start} onTouchMove={move} onTouchEnd={end} onTouchCancel={() => { gesture.current = null; }}><div className={`${styles.content}${spaced ? ` ${styles.spaced}` : ""}`}>{children}</div></div>;
}
