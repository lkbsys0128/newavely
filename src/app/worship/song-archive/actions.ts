"use server";

import { revalidatePath } from "next/cache";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { worshipArchiveFileLimit, worshipArchiveImport, type WorshipArchive } from "@/lib/worship-song-archive";
import type { ArtistVersion } from "@/lib/worship-artist-choices";

export async function readWorshipSongArtists(): Promise<ArtistVersion[] | null> {
  const { user, supabase } = await getRequestAuth();
  if (!user) return null;
  const { data, error } = await supabase.rpc("read_worship_song_artists");
  return error || !Array.isArray(data) ? null : data;
}

export async function readWorshipSongArchive() {
  const { user, supabase } = await getRequestAuth();
  if (!user) return { forbidden: true } as const;
  const { data, error } = await supabase.rpc("read_worship_song_archive");
  if (error?.code === "42501") return { forbidden: true } as const;
  if (error || !data) return { unavailable: true } as const;
  return data as WorshipArchive;
}

export async function importWorshipSongArchive(form: FormData) {
  const { user, supabase } = await getRequestAuth();
  if (!user) return { error: "wwForbidden" } as const;
  const file = form.get("archive");
  const pasted = form.get("archiveText");
  let input: unknown;
  try {
    let text: string;
    if (typeof pasted === "string" && pasted.trim()) {
      if (Buffer.byteLength(pasted) > worshipArchiveFileLimit) return { error: "worshipSongArchiveInvalid" } as const;
      text = pasted;
    } else {
      if (!(file instanceof File) || file.size === 0 || file.size > worshipArchiveFileLimit)
        return { error: "worshipSongArchiveInvalid" } as const;
      text = await file.text();
    }
    input = JSON.parse(text);
  } catch {
    return { error: "worshipSongArchiveInvalid" } as const;
  }
  const parsed = worshipArchiveImport.safeParse(input);
  if (!parsed.success) return { error: "worshipSongArchiveInvalid" } as const;
  const { data, error } = await supabase.rpc("import_worship_song_archive", { p_versions: parsed.data.versions });
  if (error?.code === "42501") return { error: "wwForbidden" } as const;
  if (error || typeof data !== "number") return { error: "worshipSongArchiveSaveError" } as const;
  revalidatePath("/worship/teams/music");
  return { added: data };
}
