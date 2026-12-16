"use server";

import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { upcomingSunday } from "@/lib/sermons";
import { seattleDate } from "@/lib/prayer-meetings";
import { announcements, checkWorshipSources, withLinks } from "@/lib/worship-sources";
import { adsConfirmed, draftScript, usesAds } from "@/lib/worship-materials";
import { isSunday, states, steps, type Week } from "@/lib/weekly-worship";

const request = z.object({
  day: z.string().refine(isSunday),
  sync: z.number().int().nonnegative().optional(),
  update: z.object({
    key: z.enum(steps), revision: z.number().int().nonnegative(),
    state: z.enum(states), assignee: z.string().trim().max(60), note: z.string().trim().max(500),
    script: z.string().max(30000).optional(), basis: z.string().max(160).optional(),
    digest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }).strict().optional(),
}).strict();

export async function worshipAction(input: z.input<typeof request>): Promise<
  {week: Week} | {error: "wwForbidden" | "wwConflict" | "wwError" | "wwCheckAds" | "wwSheetChanged" | "wwUnavailable"}> {
  const parsed = request.safeParse(input);
  if (!parsed.success) return {error:"wwError"};
  const {day, update, sync} = parsed.data;
  const current = day===upcomingSunday(seattleDate());
  if (sync!==undefined && (update || !current)) return {error:"wwError"};
  try {
    const {supabase, user} = await getRequestAuth();
    if (!user) return {error:"wwForbidden"};
    const checkAds = current && update?.state==="done" && (update.key==="ads" || usesAds(update.key));
    let materials;
    if (sync!==undefined || checkAds) {
      const {data:week,error}=await supabase.rpc("worship_week",{p_day:day});
      if (error || !week?.editor) return {error:"wwForbidden"};
      if (sync!==undefined) {
        if (sync!==week.sourceRevision) return {error:"wwConflict"};
        materials=await checkWorshipSources(day);
      } else if (week.materials) {
        if (!week.materials.digest || week.materials.sheetError) return {error:"wwCheckAds"};
        const sheet=await announcements().catch(()=>null);
        if (!sheet) return {error:"wwUnavailable"};
        if (sheet.digest!==week.materials.digest || sheet.digest!==update?.digest) return {error:"wwSheetChanged"};
      }
    }
    const {data, error} = await supabase.rpc("worship_week", {
      p_day: day,
      ...(materials && {p_materials:materials,p_revision:sync}),
      ...(update && {p_step:update.key, p_revision:update.revision, p_state:update.state,
        p_assignee:update.assignee, p_note:update.note, p_script:update.script, p_basis:update.basis}),
    });
    if (error?.message==="check_ads") return {error:"wwCheckAds"};
    if (error || !data) return {error: error?.code==="42501" ? "wwForbidden" : error?.message==="changed" ? "wwConflict" : "wwError"};
    return {week:withLinks(data)};
  } catch { return {error:"wwError"}; }
}

// Generate locally from a fresh, approved sheet. Never persist or return unselected rows.
export async function hostDraft(day:string, locale:"ko"|"en", digest:string) {
  if (day!==upcomingSunday(seattleDate()) || (locale!=="ko" && locale!=="en")) return {error:"wwError"} as const;
  try {
    const {supabase,user}=await getRequestAuth();
    if (!user) return {error:"wwForbidden"} as const;
    async function allowed() {
      const {data,error}=await supabase.rpc("worship_week",{p_day:day});
      return !error && data?.editor && data.canImport && adsConfirmed(data) && data.materials.digest===digest;
    }
    if (!await allowed()) return {error:"wwCheckAds"} as const;
    const sheet=await announcements();
    if (sheet.digest!==digest || !await allowed()) return {error:"wwSheetChanged"} as const;
    const text=draftScript(day,sheet.rows,locale);
    if (!text || text.length>30000) return {error:"wwScriptError"} as const;
    return {text} as const;
  } catch { return {error:"wwUnavailable"} as const; }
}
