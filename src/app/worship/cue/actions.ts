"use server";

import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import type { CueSources } from "@/lib/worship-cue";
import { announcements } from "@/lib/worship-sources";

export async function readCue(day: string): Promise<CueSources | "denied" | "locked" | "failed"> {
  if (typeof day !== "string" || !isSunday(day)) return "denied";
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return "denied";
    const { data, error } = await supabase.rpc("read_worship_cue", { p_day: day });
    if (error?.code === "42501") return "denied";
    if (error?.message === "week_locked") return "locked";
    if (error || data?.day !== day) return "failed";
    const { legacyDigest, ...cue }: CueSources & { legacyDigest?: string } = data;
    // Only pre-migration, confirmed sheet weeks with import permission can take this path.
    if (legacyDigest && cue.canAds && !cue.ads && day === cue.current) {
      try {
        const sheet = await announcements(day);
        if (sheet.digest === legacyDigest) cue.ads = sheet.rows;
        else cue.sheetFailed = true;
      } catch { cue.sheetFailed = true; }
    }
    return cue;
  } catch { return "failed"; }
}
