import type { Materials } from "./worship-materials";
import type { Host } from "./worship-mc";

export const steps = ["sermon", "music", "ads", "sermonSlides", "adSlides", "bulletin", "script"] as const;
export const states = ["todo", "working", "review", "done"] as const;
export type Step = typeof steps[number];
export type Progress = typeof states[number];
export type Update = { state: Progress; note: string; assignee: string; script?: string; host?: Host };
export type Task = Update & { revision: number; who: string | null; at: string; basis?: string; published?:string };
export type Revision = Pick<Task,"revision"|"at"|"who"|"script"|"host"|"state">;
export type Week = {
  day: string; editor: boolean; tasks: Partial<Record<Step, Task>>;
  editableSteps?: Step[];
  dutySteps?: Step[];
  overviewTeams?: import("./worship-workspaces").WorshipTeam[] | null;
  canManageOpening?: boolean; nextOpen?: boolean; currentSunday?: string;
  canSermon?: boolean; canBulletin?: boolean; canImport?: boolean;
  rosterPrayer?: string;
  advertisementsConfirmed?: boolean | null;
  sermonInfo?: {title:string;passage:string} | null;
  versions?: Revision[];
  materials?: Materials; checked?: string; sourceRevision?: number;
  basis?: Partial<Record<Step,string>>;
  sermon?: "ready" | "draft"; bulletin?: "published" | "draft";
  links?: Partial<Record<Step,string>>;
};

export const groups = [
  { label: "wwSources", rows: ["sermon", "music", "ads"] },
  { label: "wwProduction", rows: ["sermonSlides", "adSlides", "bulletin"] },
  { label: "wwHost", rows: ["script"] },
] as const;
export const labels = {
  sermon: ["wwSermon", "wwPastor"], music: ["wwMusic", "wwBand"], ads: ["wwAds", "wwAdsOwner"],
  sermonSlides: ["wwSermonSlides", "wwOps"], adSlides: ["wwAdSlides", "wwOps"],
  bulletin: ["wwBulletin", "wwOps"], script: ["wwScript", "wwMC"],
} as const;
export const stateLabels = { todo:"wwTodo", working:"wwWorking", review:"wwReview", done:"wwDone" } as const;

export function shiftWeek(day: string, offset: number) {
  const date = new Date(day + "T12:00:00Z");
  date.setUTCDate(date.getUTCDate() + offset * 7);
  return date.toISOString().slice(0, 10);
}

export function isSunday(day: string) {
  return /^20\d\d-\d\d-\d\d$/.test(day) && new Date(day+"T12:00:00Z").getUTCDay() === 0 && shiftWeek(day, 0) === day;
}

export function recentSteps(tasks: Week["tasks"]) {
  return steps.filter(key => tasks[key]).sort((a, b) =>
    Date.parse(tasks[b]!.at) - Date.parse(tasks[a]!.at)).slice(0, 3);
}
