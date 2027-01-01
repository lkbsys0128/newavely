"use server";

import { getRequestAuth } from "@/lib/supabase/request-auth";
import { previousViewSettings } from "@/lib/cue-carryover";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { z } from "zod";
import { cueMarks, validCueSlot, validCueViewKey, cueCustomId, cueItemIds, cueLayoutLimit, validCueAssignee, type CueSettings, type CueSources } from "@/lib/worship-cue";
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

// Only invoked by the editor. Recheck the target Sunday before reading the
// previous one, using the signed-in user's existing cue permissions for both.
export async function readPreviousCueViews(day: string) {
  if (typeof day !== "string" || !isSunday(day)) return "denied" as const;
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return "denied" as const;
    const { data: target, error } = await supabase.rpc("read_worship_cue", { p_day:day });
    if (error?.code === "42501" || error?.message === "week_locked") return "denied" as const;
    if (error || target?.day !== day) return "failed" as const;
    if (target.cueSettings?.editable !== true) return "denied" as const;
    const prior = shiftWeek(day, -1);
    if (!isSunday(prior)) return {};
    const { data, error: previousError } = await supabase.rpc("read_worship_cue", { p_day:prior });
    if (previousError?.code === "42501") return "denied" as const;
    if (previousError || data?.day !== prior || !data.cueSettings?.edits) return "failed" as const;
    return previousViewSettings(data, target);
  } catch { return "failed" as const; }
}

const rowEdit = z.object({
  seconds: z.number().int().min(0).max(3600).optional(),
  mic: z.string().trim().min(1).max(80).optional(),
  screen: z.string().trim().min(1).max(120).optional(),
  note: z.string().trim().min(1).max(500).optional(),
}).strict();
const layoutItem = z.union([
  z.enum(cueItemIds),
  rowEdit.extend({ id: z.string().regex(cueCustomId), title: z.string().trim().min(1).max(100),
    assignee: z.string().refine(validCueAssignee).optional() }),
]);
const editsInput = z.object({
  day: z.string().refine(isSunday),
  version: z.number().int().nonnegative().max(2147483647),
  edits: z.object({
    time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).optional(),
    rows: z.record(z.string().max(32), rowEdit).optional(),
    guides: z.record(z.string().max(32), z.string().trim().min(1).max(500)).optional(),
    views: z.record(z.string().refine(validCueViewKey), z.object({
      marks: z.record(z.string().refine(validCueSlot), z.enum(cueMarks)).optional(),
      guide: z.string().trim().min(1).max(500).optional(),
    }).strict()).optional(),
    removed: z.partialRecord(z.enum(cueItemIds), z.number().int().min(0).max(cueLayoutLimit + cueItemIds.length - 1)).optional(),
    layout: z.array(layoutItem).max(cueLayoutLimit)
      .refine(items => new Set(items.map(item => typeof item === "string" ? item : item.id)).size === items.length)
      .nullable().optional(),
  }).strict(),
}).strict();

export async function saveCueSettings(input: unknown): Promise<CueSettings | "invalid" | "conflict" | "denied" | "failed"> {
  const parsed = editsInput.safeParse(input);
  if (!parsed.success) return "invalid";
  const { day, version, edits } = parsed.data;
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return "denied";
    const { data, error } = await supabase.rpc("save_worship_cue_edits", { p_day: day, p_version: version, p_edits: edits });
    if (error?.code === "40001") return "conflict";
    if (error?.code === "42501" || error?.message === "week_read_only") return "denied";
    if (error?.code === "22023") return "invalid";
    if (error || !data) return "failed";
    return data as CueSettings;
  } catch {
    return "failed";
  }
}
