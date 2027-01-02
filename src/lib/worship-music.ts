import type { Task } from "./weekly-worship";
import type { WorshipPartLyrics } from "./worship-song-flow";

export const worshipSongLimit = 20;
export const worshipTitleLimit = 120;
// Keep the stored marker shared with the cue sheet, bulletin and archive SQL.
const responsePrefix = "설교 후 찬양: ";
export const responseTitleLimit = worshipTitleLimit - responsePrefix.length;
export type WorshipSong = {
  title: string; key: string; flow: string; scoreUrl: string; referenceUrl: string; partLyrics?: WorshipPartLyrics[];
  listen?: { artist: string } | { videoId: string };
  segue?: true;
};
export type WorshipMusicPlan = {
  day: string; editable: boolean; version: number; ready: boolean;
  songs: WorshipSong[]; memo: string; task: Task | null;
};

export function emptyWorshipSong(): WorshipSong {
  return { title: "", key: "", flow: "", scoreUrl: "", referenceUrl: "" };
}

export function emptyResponseSong(): WorshipSong {
  return { ...emptyWorshipSong(), title: responsePrefix };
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

export function isResponseSong(song: WorshipSong) {
  const title = song.title.trim();
  return worshipSongTitle(title) !== title;
}

export function withoutSegue(song: WorshipSong) {
  const copy = { ...song };
  delete copy.segue;
  return copy;
}

type SongRow = { id: string; song: WorshipSong };

// Keep only boundaries whose two original rows are still adjacent in the same order.
export function retainSegues(before: SongRow[], after: SongRow[]) {
  return after.map((row, i) => {
    if (!row.song.segue) return row;
    const from = before.findIndex(old => old.id === row.id);
    return from >= 0 && after[i + 1] && before[from + 1]?.id === after[i + 1].id
      ? row : { ...row, song: withoutSegue(row.song) };
  });
}

export function copyResponseSong(song: WorshipSong): WorshipSong | null {
  const title = song.title.trim();
  if (!title || title.length > responseTitleLimit || isResponseSong(song)) return null;
  return {
    ...withoutSegue(song), title: responsePrefix + title,
    ...(song.partLyrics && { partLyrics: song.partLyrics.map(part => ({ ...part })) }),
  };
}
