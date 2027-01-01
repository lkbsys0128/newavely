"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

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
    input.setRangeText(separator + message, draft.length, draft.length, "end");
    changed(input.value);
    clearChoice();
    input.focus();
    input.scrollTop = input.scrollHeight;
  }

  async function copyNote() {
    const input = field.current;
    if (!enabled || !input?.value.trim()) return;
    const text = input.value;
    const attempt = ++revision.current;
    const current = () => attempt === revision.current && field.current === input &&
      input.value === text && input.closest("dialog[open]");
    try {
      await navigator.clipboard.writeText(text);
      if (current()) setFeedback("copied");
    } catch {
      if (!current()) return;
      input.focus();
      input.select();
      setFeedback("manual");
    }
  }

  return { field, ready, feedback, changed, insertStarter, copyNote };
}
