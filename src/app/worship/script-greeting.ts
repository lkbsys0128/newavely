"use server";

import { createHash } from "node:crypto";
import { z } from "zod";
import { announcementImport, announcementRows } from "@/lib/announcements";
import { rewriteWorshipItem } from "@/lib/bulletin-generation-server";
import { seattleDate } from "@/lib/prayer-meetings";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import { upcomingSunday } from "@/lib/sermons";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { applyScriptGreeting, greetingTarget, sameGreetingAds } from "@/lib/worship-greeting";
import { adsConfirmed, canPrepareScript, scriptAdsSource, scriptRows, scriptSource, type Notice } from "@/lib/worship-materials";
import { hasSermon, hostSchema } from "@/lib/worship-mc";
import { privacyCheck } from "@/lib/worship-mc-polish";
import { prepareScript, validGreetingTopic } from "@/lib/worship-script-ai";
import { announcements, effectiveAnnouncements, withLinks } from "@/lib/worship-sources";
import type { Week } from "@/lib/weekly-worship";

const request=z.object({
  day:z.string(), revision:z.number().int().nonnegative(),
  text:z.string().min(1).max(30000),host:hostSchema,
}).strict();

// The old confirmed basis was md5(jsonb_build_array(day, sermon_ref, digest)::text).
// A draft saved before any sermon row existed can be linked to the current ads
// even when it predates independent ad-source tracking.
function beforeSermonBasis(day:string,digest:string) {
  return createHash("md5").update("["+JSON.stringify(day)+", null, "+JSON.stringify(digest)+"]").digest("hex");
}

export async function regenerateScriptGreeting(input:z.input<typeof request>) {
  const parsed=request.safeParse(input);
  if (!parsed.success || parsed.data.day!==upcomingSunday(seattleDate())) return {error:"wwError"} as const;
  const {day,revision,text,host}=parsed.data;
  if (!greetingTarget(text)) return {error:"mcGreetingTarget"} as const;
  if (roleLabBlocksExternalEffects(process.env)) return {error:"mcAiUnavailable"} as const;
  try {
    const {supabase,user}=await getRequestAuth();
    if (!user) return {error:"wwForbidden"} as const;
    async function read():Promise<Week | undefined> {
      const {data,error}=await supabase.rpc("worship_week",{p_day:day});
      if (!error && data?.day===day && data.canImport && canPrepareScript(data) &&
          (data.tasks.script?.revision ?? 0)===revision) return data;
    }
    const week=await read();
    if (!week) return {error:"wwChanged"} as const;
    const source=scriptSource(week),sermon=week.sermonInfo;
    if (!source || !hasSermon(sermon) || !sermon) return {error:"mcMissing"} as const;
    const confirmed=adsConfirmed(week),managed=!!week.materials?.managedAds;
    const digest=week.materials?.digest;
    let rows:Notice[];
    if (managed && !confirmed) {
      const {data,error}=await supabase.rpc("read_weekly_announcements",{p_day:day});
      if (error || data?.day!==day || data.approved!==false || !(data.revision>0)) return {error:"wwChanged"} as const;
      rows=scriptRows(announcementImport(announcementRows.parse(data.rows)).sections);
    } else {
      const sheet=managed ? await effectiveAnnouncements(day) : await announcements(day);
      if (sheet.digest!==digest) return {error:"wwSheetChanged"} as const;
      rows=sheet.rows;
    }
    // Only verified source data stays on the server for privacy checks. The
    // model gets the title/reference, never the prior script or roster.
    const plan=prepareScript(day,source,sermon,rows,confirmed);
    const privateText=privacyCheck(plan.protectedHost);
    const privateSpeech=(s:string)=>privateText(s.replace(/하나님|주님|예수님|성도님들?/g,""));
    if (privateSpeech(sermon.title+" "+sermon.passage)) return {error:"mcAiCheck"} as const;
    const verifiedAds=sameGreetingAds(week,host) ||
      (confirmed && !!digest && host.source===beforeSermonBasis(day,digest));
    const claim=confirmed
      ? await supabase.rpc("claim_worship_edit",{p_day:day,p_basis:source})
      : await supabase.rpc("claim_worship_draft_edit",{p_day:day,p_source:source,p_revision:revision});
    if (claim.error) return {error:claim.error.message==="rate_limit"?"mcLimit":"wwForbidden"} as const;
    try {
      const reply=await rewriteWorshipItem({day,kind:"greeting",title:sermon.title,passage:sermon.passage,instructions:""});
      const topic=reply.text.trim();
      // Pin the live revision, permissions, sermon and ad edition. A legacy
      // sheet may change even without a new persisted snapshot.
      if (!managed && (await announcements(day)).digest!==digest) return {error:"wwSheetChanged"} as const;
      const latest=await read();
      if (!latest || scriptSource(latest)!==source || scriptAdsSource(latest)!==scriptAdsSource(week) ||
          !!latest.materials?.managedAds!==managed || adsConfirmed(latest)!==confirmed ||
          latest.sermonInfo?.title!==sermon.title || latest.sermonInfo?.passage!==sermon.passage)
        return {error:"wwChanged"} as const;
      if (reply.warnings.length || !validGreetingTopic(topic,sermon.title,privateSpeech)) return {error:"mcAiCheck"} as const;
      const updated=applyScriptGreeting(withLinks(latest),text,host,topic,verifiedAds);
      return updated ?? {error:"mcGreetingTarget"} as const;
    } catch (error) {
      return {error:error instanceof Error && error.message==="not_configured"?"mcAiUnavailable":"mcAiFailed"} as const;
    }
  } catch {return {error:"wwError"} as const;}
}
