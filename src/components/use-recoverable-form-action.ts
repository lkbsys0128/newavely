"use client";

import { useActionState, useRef, type FormEvent } from "react";
import type { ActionState } from "@/app/actions";
import { recoverFormAction } from "@/lib/recover-form-action";

export type RecoveryState = ActionState & { subject?: string };
type FormAction = (state: ActionState, data: FormData) => Promise<ActionState>;

// Lock before React queues the action, including a second Enter or tap in the same render.
export function useRecoverableFormAction(save: FormAction, en: boolean) {
  const locked = useRef(false);
  const [state, action, pending] = useActionState<RecoveryState, FormData>(
    async (previous, data) => {
      try {
        const result = await recoverFormAction(() => save(previous, data), navigator.onLine !== false, en);
        return { ...result, subject: String(data.get("id") ?? "") };
      } finally {
        locked.current = false;
      }
    }, { ok: false, message: "" }
  );
  function onSubmit(event: FormEvent<HTMLFormElement>) {
    if (locked.current || pending) { event.preventDefault(); return; }
    locked.current = true;
  }
  return { state, action, pending, onSubmit };
}
