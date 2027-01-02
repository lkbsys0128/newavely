import type { KeyboardEvent } from "react";

// Only the rendered section buttons participate. Editor-only views may sit between them.
export function navigateSection(event: KeyboardEvent<HTMLElement>, select: (index: number) => void) {
  if (event.defaultPrevented || event.nativeEvent.isComposing ||
    event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const { key } = event;
  if (key !== "ArrowLeft" && key !== "ArrowRight" && key !== "Home" && key !== "End") return;

  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>(":scope > button"));
  const index = buttons.findIndex(button => button === event.target);
  if (index < 0) return;
  event.preventDefault();
  const next = key === "ArrowLeft" ? index - 1 : key === "ArrowRight" ? index + 1
    : key === "Home" ? 0 : buttons.length - 1;
  const button = buttons[next];
  if (!button) return;
  // Tab can focus an unselected endpoint. Home/End should still activate it.
  if (button.getAttribute("aria-pressed") !== "true") select(next);
  button.focus({ preventScroll: true });
  button.scrollIntoView({ block: "nearest", inline: "nearest" });
}
