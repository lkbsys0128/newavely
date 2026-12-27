import type { Task } from "./weekly-worship";
import type { WorshipPartLyrics } from "./worship-song-flow";

export const worshipSongLimit = 20;
export type WorshipSong = {
  title: string; key: string; flow: string; scoreUrl: string; referenceUrl: string; partLyrics?: WorshipPartLyrics[];
};
export type WorshipMusicPlan = {
  day: string; editable: boolean; version: number; ready: boolean;
  songs: WorshipSong[]; memo: string; task: Task | null;
};

export function emptyWorshipSong(): WorshipSong {
  return { title: "", key: "", flow: "", scoreUrl: "", referenceUrl: "" };
}

export function worshipMusicLink(value: string) {
  if (!/^https:\/\/[A-Za-z0-9][A-Za-z0-9.-]*(?:[/?#].*)?$/.test(value) || /[\s\\]/.test(value)) return "";
  try {
    const url = new URL(value);
    return url.protocol === "https:" && !url.username && !url.password ? value : "";
  } catch {
    return "";
  }
}

export function isNativeWorshipMusic(task?: Pick<Task, "basis">) {
  return Boolean(task?.basis && /^native-music:[1-9]\d*$/.test(task.basis));
}

// The same song can appear again with a different arrangement after the sermon.
export function worshipSongTitle(title: string) {
  return title.replace(/^설교\s*후\s*찬양\s*[:：]\s*/, "");
}
