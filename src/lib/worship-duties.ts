import { isSunday, steps, type Step, type Progress } from "./weekly-worship";
import type { WorshipMusicPlan } from "./worship-music";
import type { AnnouncementRow } from "./announcements";

export type Duty = { day: string; task: Step };
export type Candidate = { id: string; name: string; community: string | null };
export type Slot = Duty & Omit<Candidate, "id"> & { token: string; eligible: boolean };
export type DutyView = Duty & { assigned: string[] } & (
  { task: "script"; history: string[]; published: string | null } |
  { task: Exclude<Step, "script">; state: Progress; note: string | null;
    music: WorshipMusicPlan | null; approved: AnnouncementRow[] | null }
);

export function isDuty(value: unknown): value is Duty {
  if (!value || typeof value !== "object") return false;
  const { day, task } = value as Duty;
  return typeof day === "string" && isSunday(day) && steps.includes(task);
}
