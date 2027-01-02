"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import { bulletinVideos, youtubeId, type PraiseArchive } from "@/lib/praise-playlist";
import { worshipSongLimit } from "@/lib/worship-music";

export async function loadPraiseEditor(day: string) {
  if (typeof day !== "string" || !isSunday(day)) return null;
  const { supabase, user } = await getRequestAuth();
  if (!user) return null;
  const [result, bulletin] = await Promise.all([
    supabase.rpc("read_praise_playlists", { p_day: day, p_weeks: false }),
    supabase.rpc("get_public_bulletin"),
  ]);
  if (result.error || !result.data) return null;
  return { published: (result.data as PraiseArchive).selected, suggestions: bulletinVideos(day, bulletin.data) };
}

const link = z.string().trim().max(2000);
const input = z.object({
  day: z.string().refine(isSunday), version: z.number().int().positive(), expected: z.string().uuid().nullable(),
  publish: z.boolean(), playlist: link, videos: z.array(link).max(worshipSongLimit),
}).strict();

export async function sharePraisePlaylist(value: unknown) {
  const parsed = input.safeParse(value);
  if (!parsed.success) return { error: "invalid" } as const;
  const { day, version, expected, publish, playlist, videos } = parsed.data;
  const list = youtubeId(playlist, "list");
  const ids = videos.map(v => youtubeId(v, "video"));
  if (publish && ((playlist && !list) || videos.some((v, i) => v && !ids[i]))) return { error: "invalid" } as const;
  const { supabase, user } = await getRequestAuth();
  if (!user) return { error: "denied" } as const;
  const { data, error } = await supabase.rpc("share_praise_playlist", {
    p_day: day, p_version: version, p_expected: expected, p_list: list, p_videos: ids, p_publish: publish,
  });
  if (error) return { error: error.code === "40001" ? "changed" : "denied" } as const;
  revalidatePath("/praise");
  revalidatePath("/bulletin");
  return { edition: data as string | null } as const;
}
