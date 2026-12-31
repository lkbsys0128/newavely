import { useLayoutEffect, type RefObject } from "react";

// Some mobile browsers pan the visual viewport instead of resizing the layout.
export function useEditorViewport(
  dialog: RefObject<HTMLDialogElement | null>,
  body: RefObject<HTMLDivElement | null>,
  editing: boolean,
) {
  useLayoutEffect(() => {
    const modal = dialog.current;
    const fields = body.current;
    if (!editing || !modal || !fields) return;

    const viewport = window.visualViewport;
    let frame = 0;
    function fit() {
      if (!modal?.open || !fields) return;
      const height = Math.floor(viewport?.height ?? window.innerHeight);
      if (!height) return;
      const wide = window.innerWidth >= 480 && height < 230;
      const layout = wide ? (height < 132 ? "strip" : "side") : height < 510 ? "compact" : "normal";
      modal.setAttribute("data-editor-layout", layout);
      modal.style.setProperty("--editor-height", height + "px");
      modal.style.setProperty("--editor-top", (viewport?.offsetTop ?? 0) + "px");

      keepFocusVisible();
    }
    function keepFocusVisible() {
      const active = document.activeElement;
      if (!active || !fields?.contains(active)) return;
      const area = fields.getBoundingClientRect();
      const field = active.getBoundingClientRect();
      // Scroll the form alone, keeping the page and the action buttons in place.
      if (field.top < area.top + 4 || field.bottom > area.bottom - 4) {
        fields.scrollBy(0, field.top - area.top - (area.height - field.height) / 2);
      }
    }
    function schedule() {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(fit);
    }
    // The grid can finish resizing after the viewport event, especially on rotation.
    const observer = new ResizeObserver(keepFocusVisible);
    observer.observe(fields);
    fit();
    fields.addEventListener("focusin", schedule);
    window.addEventListener("resize", schedule);
    viewport?.addEventListener("resize", schedule);
    viewport?.addEventListener("scroll", schedule);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      fields.removeEventListener("focusin", schedule);
      window.removeEventListener("resize", schedule);
      viewport?.removeEventListener("resize", schedule);
      viewport?.removeEventListener("scroll", schedule);
      modal.removeAttribute("data-editor-layout");
      modal.style.removeProperty("--editor-height");
      modal.style.removeProperty("--editor-top");
    };
  }, [dialog, body, editing]);
}
