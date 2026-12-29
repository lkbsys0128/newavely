"use server";

import { createClient } from "@/lib/supabase/server";
import { canManagePrayer } from "@/lib/prayer-access";
import { seattleDate } from "@/lib/prayer-meetings";
import { archivedSongs } from "@/lib/prayer-song-archive";

export async function listPrayerSongs(before?: string) {
  if (before !== undefined && (typeof before !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(before))) return null;
  try {
    const client = await createClient();
    const auth = await client.auth.getUser();
    if (auth.error || !auth.data.user) return null;
    const member = await client.from("members").select("status").eq("auth_user_id", auth.data.user.id).maybeSingle();
    if (member.error || !canManagePrayer(member.data)) return null;
    const pageSize = 24;
    let query = client.from("prayer_meetings").select("event_date, entries")
      .lte("event_date", seattleDate()).order("event_date", { ascending: false }).limit(pageSize + 1);
    if (before) query = query.lt("event_date", before);
    const { data, error } = await query;
    if (error || !data) return null;
    const page = data.slice(0, pageSize);
    return { songs: archivedSongs(page), next: data.length > pageSize ? page[pageSize - 1].event_date as string : null };
  } catch { return null; }
}
