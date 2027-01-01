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

async function readSongs(day: string, indices: number[], version: number): Promise<
  { songs: WorshipSongExport[] } | { error: MessageKey }
> {
  if (typeof day !== "string" || !isSunday(day) || !Number.isInteger(version) || version < 1 || version > 2147483647 ||
      !Array.isArray(indices) || !indices.length || indices.length > worshipSongLimit) {
    return { error: "worshipMusicExportFailed" };
  }
  for (const [i, index] of indices.entries()) {
    if (!Number.isInteger(index) || index < 0 || index >= worshipSongLimit || (i > 0 && index <= indices[i - 1])) {
      return { error: "worshipMusicExportFailed" };
    }
  }
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" };
    const songs: WorshipSongExport[] = [];
    // Each RPC checks team access and the visible revision. Bound concurrency and fail the whole download.
    const batchSize = 4;
    for (let i = 0; i < indices.length; i += batchSize) {
      const results = await Promise.all(indices.slice(i, i + batchSize).map(index =>
        supabase.rpc("read_worship_song_exports", { p_day: day, p_index: index, p_version: version })));
      for (const { data, error } of results) {
        if (error?.code === "42501") return { error: "wwForbidden" };
        if (error?.code === "40001") return { error: "worshipMusicExportChanged" };
        if (error) return { error: "worshipMusicExportFailed" };
        if (!data) return { error: "worshipMusicExportNoLyrics" };
        songs.push(data as WorshipSongExport);
      }
    }
    return { songs };
  } catch {
    return { error: "worshipMusicExportFailed" };
  }
}

export async function downloadWorshipSongs(day: string, indices: number[], version: number) {
  const result = await readSongs(day, indices, version);
  if ("error" in result) return result;
  // Send each used text once. Repeated sections expand only in the browser, never in the response.
  const songs = result.songs.map((song, i) => {
    const sections = worshipLyricSections(song);
    return {
      index: indices[i], title: song.title,
      flow: sections.map(part => part.label).join("→"),
      partLyrics: [...new Map(sections.map(part => [part.label, part])).values()],
    };
  });
  return { songs };
}

export async function readWorshipSongOrder(day: string, index: number, version: number): Promise<
  { order: string[] } | { error: MessageKey }
> {
  const result = await readSongs(day, [index], version);
  if ("error" in result) return result;
  const order = worshipLyricSections(result.songs[0]).map(section => section.label);
  return order.length ? { order } : { error: "worshipMusicExportNoLyrics" };
}

export async function downloadWorshipSong(day: string, index: number, version: number): Promise<
  { file: NonNullable<ReturnType<typeof worshipSongTextFile>> } | { error: MessageKey }
> {
  const result = await readSongs(day, [index], version);
  if ("error" in result) return result;
  const file = worshipSongTextFile(result.songs[0], index);
  return file ? { file } : { error: "worshipMusicExportNoLyrics" };
}
