"use client";

import { useEffect, useEffectEvent, useRef, useState, type MouseEvent } from "react";

// The note lives only in its textarea. The separate name field is never read.
export function usePostcardDraft(enabled: boolean, clearChoice: () => void) {
  const field = useRef<HTMLTextAreaElement>(null);
  const clearSuggestion = useEffectEvent(clearChoice);
  const [ready, setReady] = useState(false);
  const [feedback, setFeedback] = useState<"copied" | "manual">();
  const revision = useRef(0);

  // A late clipboard rejection must not steal focus after a close and reopen.
  // Keep the draft in its field, but end this interaction with the dialog.
  useEffect(() => {
    if (!enabled) return;
    const modal = field.current?.closest("dialog");
    function reset() {
      revision.current++;
      setFeedback(undefined);
      clearSuggestion();
    }
    modal?.addEventListener("close", reset);
    return () => modal?.removeEventListener("close", reset);
  }, [enabled]);

  function changed(text: string) {
    revision.current++;
    setReady(!!text.trim());
    setFeedback(undefined);
  }

  function insertStarter(message: string) {
    const input = field.current;
    if (!enabled || !input) return;
    // Keep the draft intact even if part of it was selected.
    const draft = input.value;
    const separator = draft && !draft.endsWith("\n") ? "\n" : "";
    const addition = separator + message;
    input.focus();
    input.setSelectionRange(draft.length, draft.length);
    // A native edit gives the whole insertion one undo step. Changing a range
    // directly leaves earlier typing in the browser's undo stack at stale offsets.
    const doc = input.ownerDocument;
    if (doc.activeElement === input) doc.execCommand?.("insertText", false, addition);
    // Some browsers do not support the editing command. Check the actual text
    // rather than its return value so the fallback never appends twice.
    if (input.value === draft) {
      input.value = draft + addition;
      changed(input.value);
    }
    clearChoice();
    input.scrollTop = input.scrollHeight;
  }

  async function copyNote(event: MouseEvent<HTMLButtonElement>) {
    const input = field.current;
    if (!enabled || !input?.value.trim()) return;
    const button = event.currentTarget;
    const text = input.value;
    const attempt = ++revision.current;
    const current = () => attempt === revision.current && field.current === input &&
      input.value === text && input.closest("dialog[open]");
    try {
      await navigator.clipboard.writeText(text);
      if (current()) setFeedback("copied");
    } catch {
      if (!current()) return;
      if (button.ownerDocument.activeElement === button) {
        input.focus();
        input.select();
      }
      setFeedback("manual");
    }
  }

  return { field, ready, feedback, changed, insertStarter, copyNote };
}
