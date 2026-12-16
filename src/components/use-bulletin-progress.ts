"use client";

import { useState } from "react";
import { bulletinStages, type AiProgressState } from "@/lib/ai-generation-progress";
import type { GenerationKind } from "@/lib/bulletin-generation";
import { prepareBulletinWithProgress, type BulletinPreparationResult } from "@/lib/bulletin-progress-client";
import type { MessageKey } from "@/lib/i18n";

type BulletinProgress = {
  id: string; context: string; attempt: number; kind: GenerationKind; step: number; state: AiProgressState; message?: MessageKey;
};

export function useBulletinProgress() {
  const [progress, setProgress] = useState<BulletinProgress>();

  async function prepare(input: { id: string; kind: GenerationKind } & Record<string, unknown>, context: string): Promise<BulletinPreparationResult> {
    const { id, kind } = input;
    setProgress((previous) => ({ id, context, kind, attempt: (previous?.attempt ?? 0) + 1, step: 0, state: "active" }));
    const update = (values: Partial<Pick<BulletinProgress, "step" | "state" | "message">>) => {
      setProgress((current) => current?.id === id && current.state === "active" ? { ...current, ...values } : current);
    };
    try {
      const result = await prepareBulletinWithProgress(input, (stage) => update({ step: bulletinStages.indexOf(stage) }));
      update({ state: result.candidate ? "complete" : result.error === "bulletinAiRunning" ? "uncertain" : "failed", message: result.error });
      return result;
    } catch (error) {
      update({ state: "uncertain", message: "bulletinAiConnection" });
      throw error;
    }
  }

  async function cancel(id: string) {
    setProgress((current) => current?.id === id ? { ...current, state: "uncertain" } : current);
    let cancelled = false;
    try {
      const response = await fetch("/api/bulletin-generation/cancel", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ id }),
      });
      cancelled = response.ok;
    } catch { /* A failed connection leaves the original request available to recover by ID. */ }
    setProgress((current) => current?.id === id && current.state === "uncertain"
      ? { ...current, state: cancelled ? "cancelled" : "uncertain", message: cancelled ? undefined : "bulletinAiConnection" }
      : current);
    return cancelled;
  }

  return { progress, prepare, cancel, reset: () => setProgress(undefined) };
}
