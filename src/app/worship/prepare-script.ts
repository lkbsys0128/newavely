"use server";

import { announcementImport, announcementRows } from "@/lib/announcements";
import { applyPublishedStyle } from "@/lib/worship-script-style";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { adsConfirmed, canPrepareScript, scriptAdsSource, scriptRows, scriptSource, type Notice } from "@/lib/worship-materials";
import { draftFromAnnouncements, hostFields } from "@/lib/worship-mc";
import { announcements } from "@/lib/worship-sources";
import { assembleScript, prepareScript, reviewScriptReply } from "@/lib/worship-script-ai";
import { generateWorshipScript } from "@/lib/bulletin-generation-server";
import { privacyCheck } from "@/lib/worship-mc-polish";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import type { Week } from "@/lib/weekly-worship";

// Only saved, current-week drafts. The AI mode is explicit and shares the
// confirmed writer's permission, quota and audit trail. No publication here.
export async function preparePendingScript(day: string, source: string, previous: string, ai=false, revision?:number) {
  if (day !== upcomingSunday(seattleDate()) || typeof previous !== "string" || previous.length > 30000 ||
      typeof ai !== "boolean" || (ai && (!Number.isSafeInteger(revision) || (revision ?? -1)<0)))
    return { error: "wwError" } as const;
  if (ai && roleLabBlocksExternalEffects(process.env)) return {error:"mcAiUnavailable"} as const;
  try {
    const { user, supabase } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" } as const;
    async function current(): Promise<Week | undefined> {
      const { data, error } = await supabase.rpc("worship_week", { p_day: day });
      if (!error && data?.day === day && canPrepareScript(data) && !adsConfirmed(data) &&
          scriptSource(data) === source && (!ai || (data.canImport && (data.tasks.script?.revision ?? 0)===revision))) return data;
    }
    const week = await current();
    if (!week) return { error: "wwChanged" } as const;
    let rows: Notice[];
    const managed=!!week.materials?.managedAds;
    if (managed) {
      const { data, error } = await supabase.rpc("read_weekly_announcements", { p_day: day });
      if (error || data?.day !== day || data.approved !== false || !(data.revision > 0))
        return { error: "wwChanged" } as const;
      rows = scriptRows(announcementImport(announcementRows.parse(data.rows)).sections);
    } else {
      const sheet = await announcements(day);
      if (sheet.digest !== week.materials?.digest) return { error: "wwSheetChanged" } as const;
      rows = sheet.rows;
    }
    const latest = await current();
    if (!latest || !!latest.materials?.managedAds!==managed || latest.tasks.script?.revision !== week.tasks.script?.revision)
      return { error: "wwChanged" } as const;
    if (!rows.some(row => row.phase === "start")) return { error: "wwNoOpening" } as const;
    // We read a saved managed edition using the editor’s own session. This is
    // a private draft, not a new approval or a source for public readers.
    const result = draftFromAnnouncements(rows, { ...hostFields(day, latest.sermonInfo), source }, "all", previous, false, managed);
    result.host.adsSource=scriptAdsSource(latest);
    if (!result.text || result.text.length > 30000) return { error: "wwScriptLimit" } as const;
    if (!ai) return result;
    const sermon=latest.sermonInfo;
    const plan=prepareScript(day,source,sermon,rows,false,managed);
    plan.base.host.adsSource=scriptAdsSource(latest);
    const privacy=privacyCheck(plan.protectedHost);
    if (privacy((plan.input.title+" "+plan.input.passage).replace(/하나님|주님|예수님/g,"")))
      return {error:"mcAiCheck"} as const;
    if (plan.input.items.length>50 || JSON.stringify(plan.input).length>30000)
      return {error:"wwScriptLimit"} as const;
    const claim=()=>supabase.rpc("claim_worship_draft_edit",{p_day:day,p_source:source,p_revision:revision});
    const permit=await claim();
    if (permit.error) return {error:permit.error.message==="rate_limit"?"mcLimit":"wwForbidden"} as const;
    // Recheck a legacy live sheet after the provider returns. Managed saves
    // advance sourceRevision, including approval, so no second roster read.
    async function stillCurrent() {
      if (!managed && (await announcements(day)).digest!==week!.materials?.digest) return undefined;
      const next=await current();
      return next && !!next.materials?.managedAds===managed &&
        next.sermonInfo?.title===sermon?.title && next.sermonInfo?.passage===sermon?.passage ? next : undefined;
    }
    try {
      const styleWeeks=await applyPublishedStyle(supabase,day,plan);
      const reply=await generateWorshipScript(plan.input,undefined,"draft");
      let verified=await stillCurrent();
      if (!verified) return {error:"wwChanged"} as const;
      let review=reviewScriptReply(plan,reply);
      if (review.issues.length) {
        const second=await claim();
        if (second.error && second.error.message!=="rate_limit") return {error:"wwForbidden"} as const;
        if (!second.error) {
          const items=plan.input.items.filter(row=>!review.blocks.has(Number(row.id)));
          const retry=await generateWorshipScript({...plan.input,items},!plan.sermonReady || review.greeting?"items":"greeting","draft").catch(()=>null);
          verified=await stillCurrent();
          if (!verified) return {error:"wwChanged"} as const;
          if (retry) review=reviewScriptReply(plan,retry,review);
        }
      }
      const generated=assembleScript(plan,review,undefined);
      if (!generated) return {error:"mcAiCheck"} as const;
      return {...generated,styleWeeks,week:verified};
    } catch (error) {
      return {error:error instanceof Error && error.message==="not_configured"?"mcAiUnavailable":"mcAiFailed"} as const;
    }
  } catch { return { error: "wwError" } as const; }
}
