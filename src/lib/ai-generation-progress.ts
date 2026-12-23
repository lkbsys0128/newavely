import type { MessageKey } from "./i18n";
import type { GenerationKind } from "./bulletin-generation";

export const bulletinStages = ["input", "provider", "validation", "save"] as const;
export type BulletinStage = typeof bulletinStages[number];

export function bulletinProgressSteps(kind: GenerationKind): readonly MessageKey[] {
  const draft = kind === "sermon" ? "aiProgressTranslation" : kind === "sharing" ? "aiProgressSharing" : "aiProgressAnnouncements";
  return ["aiProgressInput", draft, "aiProgressBulletinValidation", "aiProgressBulletinSave"];
}

export const prayerProgressSteps = [
  "aiProgressRequest", "aiProgressQueue", "aiProgressResearch", "aiProgressPrayerValidation", "aiProgressPrayerSave",
] as const satisfies readonly MessageKey[];

export const prayerRegenerationProgressSteps = [...prayerProgressSteps.slice(0, -1), "aiProgressPrayerDraft"] as const;

export const prayerProgressMessages = {
  validation: "악보와 말씀 자료를 검증하고 있습니다.",
  save: "검증한 기도회 순서지를 저장하고 있습니다.",
} as const;

export type PrayerProgressStage = "queue" | "research" | keyof typeof prayerProgressMessages;
export const prayerProgressStageIndex = { queue: 1, research: 2, validation: 3, save: 4 } as const;

export type AiProgressState = "active" | "complete" | "failed" | "cancelled" | "needsInput" | "uncertain";

export function milestonePercentage(step: number | undefined, total: number, state: AiProgressState): number | undefined {
  if (state === "complete") return 100;
  if (step === undefined || total < 1) return undefined;
  return Math.floor(Math.max(0, Math.min(step, total - 1)) * 100 / total);
}
