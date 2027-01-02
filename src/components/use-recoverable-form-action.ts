"use client";

import { startTransition, useActionState, useRef, useState, type FormEvent } from "react";
import type { ActionState } from "@/app/actions";
import { recoverFormAction } from "@/lib/recover-form-action";

export type RecoveryState = ActionState & { subject?: string };
type FormAction = (state: ActionState, data: FormData) => Promise<ActionState>;
const emptyFeedback: RecoveryState = { ok: false, message: "" };

// Lock before React queues the action, including a second Enter or tap in the same render.
export function useRecoverableFormAction(save: FormAction, en: boolean) {
  const locked = useRef(false);
  const [dismissed, setDismissed] = useState<RecoveryState>();
  const [state, action, pending] = useActionState<RecoveryState, FormData>(
    async (previous, data) => {
      try {
        const result = await recoverFormAction(() => save(previous, data), navigator.onLine !== false, en);
        return { ...result, subject: String(data.get("id") ?? "") };
      } finally {
        locked.current = false;
      }
    }, emptyFeedback
  );
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    // React resets the form even when the action resolves to { ok: false }.
    // Dispatch the captured values ourselves so native selects keep the draft.
    event.preventDefault();
    if (locked.current || pending) return;
    const data = new FormData(event.currentTarget);
    locked.current = true;
    startTransition(() => action(data));
  }
  // Reopening a discarded draft must not announce an old result for the same person.
  return { state: dismissed === state ? emptyFeedback : state, action, pending, onSubmit,
    clearFeedback: () => setDismissed(state) };
}
