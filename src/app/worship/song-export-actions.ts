"use server";

import type { MessageKey } from "@/lib/i18n";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import { worshipSongLimit } from "@/lib/worship-music";
import { worshipLyricSections, worshipSongTextFile, type WorshipSongExport, type WorshipSongExportList } from "@/lib/worship-song-export";

export async function readWorshipSongExportList(day: string): Promise<WorshipSongExportList | null> {
  if (typeof day !== "string" || !isSunday(day)) return null;
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return null;
    const { data, error } = await supabase.rpc("read_worship_song_exports", { p_day: day });
    return !error && data ? data as WorshipSongExportList : null;
  } catch {
    return null;
  }
}

async function readSong(day: string, index: number, version: number): Promise<
  { song: WorshipSongExport } | { error: MessageKey }
> {
  if (typeof day !== "string" || !isSunday(day) || !Number.isInteger(index) || index < 0 ||
      index >= worshipSongLimit || !Number.isInteger(version) || version < 1 || version > 2147483647) {
    return { error: "worshipMusicExportFailed" };
  }
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" };
    const { data, error } = await supabase.rpc("read_worship_song_exports", { p_day: day, p_index: index, p_version: version });
    if (error?.code === "42501") return { error: "wwForbidden" };
    if (error?.code === "40001") return { error: "worshipMusicExportChanged" };
    if (error) return { error: "worshipMusicExportFailed" };
    return data ? { song: data as WorshipSongExport } : { error: "worshipMusicExportNoLyrics" };
  } catch {
    return { error: "worshipMusicExportFailed" };
  }
}

export async function readWorshipSongOrder(day: string, index: number, version: number): Promise<
  { order: string[] } | { error: MessageKey }
> {
  const result = await readSong(day, index, version);
  if ("error" in result) return result;
  const order = worshipLyricSections(result.song).map(section => section.label);
  return order.length ? { order } : { error: "worshipMusicExportNoLyrics" };
}

export async function downloadWorshipSong(day: string, index: number, version: number): Promise<
  { file: NonNullable<ReturnType<typeof worshipSongTextFile>> } | { error: MessageKey }
> {
  const result = await readSong(day, index, version);
  if ("error" in result) return result;
  const file = worshipSongTextFile(result.song, index);
  return file ? { file } : { error: "worshipMusicExportNoLyrics" };
}
