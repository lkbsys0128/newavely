import type { MessageKey } from "./i18n";
import { stateLabels, steps, type Progress, type Step, type Week } from "./weekly-worship";
import { adsConfirmed, needsReview, usesAds } from "./worship-materials";
import { isNativeWorshipMusic } from "./worship-music";

export const slideReviewLabels = {
  todo: "wwSlideReviewPending", working: "wwSlideReviewing", review: "wwReview",
  done: "wwSlideReviewed",
} as const;

export function isSlideTask(step: Step): step is "sermonSlides" | "adSlides" {
  return step === "sermonSlides" || step === "adSlides";
}

export function worshipSlideFile(week: Week, step: "sermonSlides" | "adSlides"): MessageKey {
  if (week.materials?.driveError) return "wwSlideFileUnavailable";
  const archive = step === "sermonSlides" ? week.materials?.sermonZip : week.materials?.adsZip;
  if (archive) return "wwSlideFileUploaded";
  return week.checked ? "wwSlideFileMissing" : "wwSlideFileUnchecked";
}

export function worshipTaskProgress(week: Week, key: Step): Progress {
  const task = week.tasks[key];
  if (key === "ads") return adsConfirmed(week) ? "done" : "review";
  if (key === "music") return task && isNativeWorshipMusic(task) ? task.state : "todo";
  if (key === "bulletin") return week.bulletin === "published" ? "done" : week.bulletin === "draft" ? "review" : "todo";
  if (isSlideTask(key) && task?.state === "done" &&
      (worshipSlideFile(week, key) !== "wwSlideFileUploaded" || (key === "adSlides" && !adsConfirmed(week)))) return "review";
  return needsReview(week, key) ? "review" : task?.state ?? "todo";
}

export function worshipTaskStatus(week: Week, key: Step, current: string): { state: Progress; label: MessageKey; file?: MessageKey } {
  const state = worshipTaskProgress(week, key);
  if (key === "ads") return { state, label: state === "done" ? "wwApproved" : week.day > current ? "wwAdsLater" : "adsPending" };
  if (key === "music") return { state, label: state === "done" ? "wwSetlistConfirmed" : state === "todo" ? "wwSetlistMissing" : "wwSetlistDraft" };
  if (key === "bulletin") return { state, label: state === "done" ? "wwPublished" : state === "review" ? "wwBulletinDraftPending" : "wwBulletinUnpublished" };
  if (isSlideTask(key)) {
    return { state, label: slideReviewLabels[state], file: worshipSlideFile(week, key) };
  }
  const waiting = state === "todo" && week.day > current && worshipWaitsForAds(week, key, current);
  return { state: waiting ? "review" : state, label: waiting ? "wwAdsWaiting" : stateLabels[state] };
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
