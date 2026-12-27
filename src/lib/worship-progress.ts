import { steps, type Progress, type Step, type Week } from "./weekly-worship";
import { adsConfirmed, needsReview, usesAds } from "./worship-materials";

export function worshipTaskProgress(week: Week, key: Step): Progress {
  return needsReview(week, key) ? "review" : week.tasks[key]?.state ?? "todo";
}

export function worshipWaitsForAds(week: Week, key: Step, current: string) {
  return Boolean((week.day > current || week.materials) && usesAds(key) && !adsConfirmed(week));
}

export function nextWorshipTask(week: Week, current: string): Step | undefined {
  if (week.day < current) return;
  if (week.day === current && !adsConfirmed(week)) return "ads";

  const actionable = steps.filter(key =>
    !(key === "ads" && week.day > current) && !worshipWaitsForAds(week, key, current)
  );
  for (const state of ["review", "working", "todo"] as const) {
    const task = actionable.find(key => worshipTaskProgress(week, key) === state);
    if (task) return task;
  }
}
