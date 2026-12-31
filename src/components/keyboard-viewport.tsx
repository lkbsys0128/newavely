"use client";

import { useEffect } from "react";

function editor() {
  const field = document.activeElement;
  if (!(field instanceof HTMLElement) || field.closest("dialog[data-editing]")) return null;
  if (field instanceof HTMLInputElement) {
    if (field.readOnly || !/^(text|email|tel|number|password|search|url)$/.test(field.type)) return null;
  } else if (!(field instanceof HTMLTextAreaElement && !field.readOnly) && !field.isContentEditable) {
    return null;
  }
  return field.inputMode === "none" ? null : field;
}

const panels = "dialog, .member-detail-modal, .confirm-modal";

// Only move a field on focus or resize. Scrolling to an action must never snap back.
function reveal(field: HTMLElement, top: number, height: number) {
  const box = field.getBoundingClientRect();
  const panel = field.closest(panels);
  const bounds = panel?.getBoundingClientRect();
  const start = Math.max(top, bounds?.top ?? top);
  const end = Math.min(top + height, bounds?.bottom ?? top + height);
  if (box.top >= start + 4 && box.bottom <= end - 4) return;
  // Scroll the modal without moving the underlying page.
  if (panel) panel.scrollTop += (box.top + box.bottom - start - end) / 2;
  else window.scrollBy(0, (box.top + box.bottom - start - end) / 2);
}

export function KeyboardViewport() {
  useEffect(() => {
    const root = document.documentElement;
    const viewport = window.visualViewport;
    const mobile = matchMedia("(any-pointer: coarse), (max-width: 1024px)");
    let frame = 0;
    let release = 0;
    let target: HTMLElement | null = null;
    // A layout-resizing keyboard changes innerHeight too. Remember the idle size
    // for this width so that rotation is not mistaken for opening a keyboard.
    let idleWidth = window.innerWidth;
    let idleHeight = window.innerHeight;

    // Dialog layout and textarea height can settle a frame after a keyboard resize.
    function keepVisible() {
      if (!target?.isConnected) return reset();
      if (target === document.activeElement) {
        reveal(target, Math.max(0, viewport?.offsetTop ?? 0), viewport?.height ?? window.innerHeight);
      }
    }
    const observer = new ResizeObserver(keepVisible);

    function reset() {
      observer.disconnect();
      cancelAnimationFrame(frame);
      clearTimeout(release);
      if (!target) return;
      target.removeAttribute("data-keyboard-field");
      target = null;
      root.removeAttribute("data-keyboard");
      root.style.removeProperty("--visible-height");
      root.style.removeProperty("--visible-top");
      window.dispatchEvent(new Event("newavely:keyboard-closed"));
    }

    function fit() {
      if (!mobile.matches) return reset();
      const field = editor();
      if (!field) {
        idleWidth = window.innerWidth;
        idleHeight = window.innerHeight;
        return;
      }
      const height = Math.floor(viewport?.height ?? window.innerHeight);
      const top = Math.max(0, viewport?.offsetTop ?? 0);
      if (!height) return;
      // Android Back dismisses the IME without blurring. Ignore small changes
      // from the browser toolbar, and keep listening for a second tap.
      const sameWidth = window.innerWidth === idleWidth;
      const fullHeight = sameWidth ? Math.max(idleHeight, window.innerHeight) : window.innerHeight;
      if (fullHeight - height < 80 && height >= 260) {
        idleWidth = window.innerWidth;
        idleHeight = fullHeight;
        reset();
        return;
      }
      if (target !== field) {
        target?.removeAttribute("data-keyboard-field");
        observer.disconnect();
        target = field;
        observer.observe(field);
        const panel = field.closest(panels);
        if (panel) observer.observe(panel);
        field.setAttribute("data-keyboard-field", "");
      }
      root.dataset.keyboard = height < 260 ? "short" : "open";
      root.style.setProperty("--visible-height", height + "px");
      root.style.setProperty("--visible-top", top + "px");
      // WebKit applies the extra document scroll range on the next layout pass.
      frame = requestAnimationFrame(keepVisible);
    }

    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    }
    function pan() {
      // Follow iOS viewport panning without interfering with a manual swipe.
      if (target && viewport) root.style.setProperty("--visible-top", Math.max(0, viewport.offsetTop) + "px");
    }
    function focus() {
      if (!editor()) return;
      clearTimeout(release);
      schedule();
    }
    // Keep the button under the finger through pointerup and click.
    function blur() {
      if (!target) return;
      clearTimeout(release);
      release = window.setTimeout(reset, 200);
    }

    focus();
    document.addEventListener("focusin", focus);
    document.addEventListener("focusout", blur);
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", pan);
    return () => {
      document.removeEventListener("focusin", focus);
      document.removeEventListener("focusout", blur);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", pan);
      reset();
    };
  }, []);
  return null;
}
