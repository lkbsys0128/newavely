import { bulletinStages, type BulletinStage } from "./ai-generation-progress";
import type { GenerationCandidate } from "./bulletin-generation";
import type { generationErrorMessages } from "./bulletin-generation-errors";

export type BulletinPreparationResult = {
  candidate?: GenerationCandidate;
  error?: typeof generationErrorMessages[keyof typeof generationErrorMessages];
  requestId?: string;
};

export type BulletinProgressEvent = { stage: BulletinStage } | { result: BulletinPreparationResult };

export async function prepareBulletinWithProgress(input: unknown, report: (stage: BulletinStage) => void): Promise<BulletinPreparationResult> {
  const response = await fetch("/api/bulletin-generation/prepare", {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(input),
  });
  if (!response.ok || !response.body) throw new Error("bulletin-progress-unavailable");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let pending = "";
  let reported = -1;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) throw new Error("bulletin-result-unconfirmed");
      pending += value;
      const lines = pending.split("\n");
      pending = lines.pop() ?? "";
      for (const line of lines) {
        if (!line) continue;
        const event: BulletinProgressEvent = JSON.parse(line);
        if ("result" in event) return event.result;
        const stage = bulletinStages.indexOf(event.stage);
        if (stage > reported) {
          reported = stage;
          report(event.stage);
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
