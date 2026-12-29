"use server";

import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import type { CueSources } from "@/lib/worship-cue";
import { announcements } from "@/lib/worship-sources";
import { worshipTaskProgress } from "@/lib/worship-progress";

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
    // Older reviews can predate the file check. Use the same week and team gate
    // for the snapshot; only the two readiness booleans leave this action.
    if (cue.slides?.sermonSlides || cue.slides?.adSlides) {
      const { data: week, error: fileError } = cue.team === "service"
        ? await supabase.rpc("worship_team_week", { p_day:day, p_team:"service" })
        : await supabase.rpc("worship_week", { p_day:day });
      const checked = !fileError && week?.day === day;
      cue.slides = {
        sermonSlides: cue.slides.sermonSlides && checked && worshipTaskProgress(week, "sermonSlides") === "done",
        adSlides: cue.slides.adSlides && checked && worshipTaskProgress(week, "adSlides") === "done",
      };
    }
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
