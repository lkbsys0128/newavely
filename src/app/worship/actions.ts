"use server";

import { z } from "zod";
import { isNativeWorshipMusic } from "@/lib/worship-music";
import { syncBulletinWorshipDraft } from "@/lib/bulletin-worship-sync-server";
import { applyPublishedStyle } from "@/lib/worship-script-style";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { upcomingSunday } from "@/lib/sermons";
import { seattleDate } from "@/lib/prayer-meetings";
import { announcements, effectiveAnnouncements, checkWorshipSources, withLinks, WorshipSheetError } from "@/lib/worship-sources";
import { isSlideTask, worshipSlideFile } from "@/lib/worship-progress";
import { adsConfirmed, canDraftFromSheet, scriptAdsSource, sheetErrorLabel, usesAds } from "@/lib/worship-materials";
import { isSunday, shiftWeek, states, steps, type Week } from "@/lib/weekly-worship";

import { draftFromAnnouncements, publicationIssue, hostFields, hostSchema, scriptDraftIssue, sameFacts, incomplete, type Host, type Scope, type ScriptPosition } from "@/lib/worship-mc";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { applyPolish, polishSources } from "@/lib/worship-mc-polish";
import { prepareScript, reviewScriptReply, assembleScript } from "@/lib/worship-script-ai";
import { generateWorshipScript, rewriteWorshipBatch, rewriteWorshipItem } from "@/lib/bulletin-generation-server";
import type { MessageKey } from "@/lib/i18n";
import { parseWorshipTeam, tasksForWorshipView, type WorshipTeam } from "@/lib/worship-workspaces";

const request = z.object({
  day: z.string().refine(isSunday),
  sync: z.number().int().nonnegative().optional(),
  update: z.object({
    key: z.enum(steps), revision: z.number().int().nonnegative(),
    state: z.enum(states), assignee: z.string().trim().max(60), note: z.string().trim().max(500),
    host:hostSchema.optional(), reviewed:z.boolean().optional(),
    script: z.string().max(30000).optional(), basis: z.string().max(160).optional(),
    digest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
  }).strict().optional(),
}).strict();

export async function worshipAction(input: z.input<typeof request>): Promise<
  {week: Week; syncDeferred?: boolean} | {error: MessageKey; position?:ScriptPosition}> {
  const parsed = request.safeParse(input);
  if (!parsed.success) return {error:"wwError"};
  const {day, update, sync} = parsed.data;
  const sunday=upcomingSunday(seattleDate());
  const current=day===sunday, early=day>sunday;
  if (sync!==undefined && update) return {error:"wwError"};
  if (day<sunday && (update || sync!==undefined)) return {error:"wwPast"};
  if (day>shiftWeek(sunday,1)) return {error:"wwLocked"};
  try {
    const {supabase, user} = await getRequestAuth();
    if (!user) return {error:"wwForbidden"};
    const checkAds = current && update?.state==="done" && (update.key==="ads" || usesAds(update.key));
    let materials, review;
    let confirmedAds: Awaited<ReturnType<typeof effectiveAnnouncements>> | undefined;
    const publishing=update?.key==="script" && update.state==="done";
    if (publishing && (!current || !update.reviewed)) return {error:"mcReview"};
    if (update?.key==="script" && !publishing && update.state!=="review") return {error:"mcReview"};
    const slide = update?.state === "done" && isSlideTask(update.key) ? update.key : undefined;
    if (sync!==undefined || checkAds || slide) {
      const {data:week,error}=await supabase.rpc("worship_week",{p_day:day});
      if (error?.message==="week_locked" || (early && week && !week.nextOpen)) return {error:"wwLocked"};
      if (error || !(week?.editor || (slide && week?.editableSteps?.includes(slide)))) return {error:"wwForbidden"};
      if (publishing && (!week.canImport || !adsConfirmed(week))) return {error:"wwCheckAds"};
      if (slide && worshipSlideFile(week, slide) !== "wwSlideFileUploaded") return {error:"wwSlideFileRequired"};
      if (sync!==undefined) {
        if (sync!==week.sourceRevision) return {error:"wwConflict"};
        materials=await sharedSources(day,sync,early,week);
      } else if (checkAds && (week.materials || update?.key==="ads")) {
        if (update?.key==="ads" && week.materials?.managedAds) return {error:"wwCheckAds"};
        if (week.materials?.sheetError) return {error:sheetErrorLabel(week.materials.sheetIssue)};
        if (!week.materials?.digest) return {error:"wwCheckAds"};
        let sheet;
        try { sheet=week.materials?.managedAds ? await effectiveAnnouncements(day) : await announcements(day); }
        catch (error) {return {error:sheetErrorLabel(error instanceof WorshipSheetError?error.issue:undefined)};}
        if (sheet.digest!==week.materials.digest || sheet.digest!==update?.digest) return {error:"wwSheetChanged"};
        if (update?.key==="ads") confirmedAds=sheet;
        if (publishing) {
          const task=week.tasks.script;
          if (!task || task.revision!==update.revision || task.state!=="review" || task.script!==update.script) return {error:"wwConflict"};
          if (!update.host || update.host.source!==week.basis.script) return {error:"wwChanged"};
          if (task.host?.manual!==update.host.manual) return {error:"wwConflict"};
          let position:ScriptPosition | undefined;
          const issue=publicationIssue(update.host,update.script ?? "",sheet.rows,at=>{position=at;});
          if (issue) return {error:issue,...(position && {position})};
          const result=await createServiceRoleClient().rpc("review_worship_script",{
            p_day:day,p_revision:update.revision,p_user:user.id,
          });
          if (result.error || !result.data) return {error:"wwConflict"};
          review=result.data;
        }
      }
    }
    const {data, error} = await supabase.rpc("worship_week", {
      p_day: day,
      ...(materials && {p_materials:materials,p_revision:sync}),
      ...(update && {p_step:update.key, p_revision:update.revision, p_state:update.state,
        p_assignee:update.assignee, p_note:update.note, p_script:update.script,p_host:update.host,p_review:review, p_basis:update.basis}),
    });
    if (error?.message==="week_locked" || (early && data && !data.nextOpen)) return {error:"wwLocked"};
    if (error?.message==="week_read_only") return {error:"wwPast"};
    if (error?.message==="review_required") return {error:"mcReview"};
    if (error?.message==="check_ads") return {error:"wwCheckAds"};
    if (error || !data) return {error: error?.code==="42501" ? "wwForbidden" : error?.message==="changed" ? "wwConflict" : "wwError"};
    const syncResult = confirmedAds ? await syncBulletinWorshipDraft(day, { ads: confirmedAds })
      : update?.key === "sermon" && update.state === "done" ? await syncBulletinWorshipDraft(day, { only: "sermon" })
      : undefined;
    const syncDeferred = syncResult && ("error" in syncResult
      ? syncResult.error === "unavailable" || syncResult.error === "stale" : syncResult.view.adsUnavailable);
    const syncedDraft = syncResult && "view" in syncResult && syncResult.view.updated > 0;
    return {week:withLinks({...data,currentSunday:sunday,editor:data.editor && day>=sunday,
      ...(syncedDraft && { bulletin:"draft" })}),syncDeferred};
  } catch { return {error:"wwError"}; }
}

export async function readWorshipTeamWeek(day: string, team: WorshipTeam): Promise<{ week: Week } | { error: MessageKey }> {
  if (typeof day !== "string" || !isSunday(day) || !parseWorshipTeam(team)) return { error: "wwError" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "wwForbidden" };
    const { data, error } = await supabase.rpc("worship_team_week", { p_day: day, p_team: team });
    if (error?.message === "week_locked") return { error: "wwLocked" };
    if (error || !data) return { error: error?.code === "42501" ? "wwForbidden" : "wwError" };
    const week = withLinks({ ...data, currentSunday: upcomingSunday(seattleDate()) });
    // A team assignment grants the status view, not a link to the source sheet.
    const links = Object.fromEntries(tasksForWorshipView(team).filter(key => key !== "ads")
      .map(key => [key, week.links?.[key]]));
    return { week: { ...week, links } };
  } catch {
    return { error: "wwError" };
  }
}

export async function setNextWorshipOpen(day:string,open:boolean):Promise<{week:Week}|{error:MessageKey}> {
  const sunday=upcomingSunday(seattleDate());
  if (day!==shiftWeek(sunday,1) || typeof open!=="boolean") return {error:"wwLocked"};
  try {
    const {supabase,user}=await getRequestAuth();
    if (!user) return {error:"wwForbidden"};
    const {error}=await supabase.rpc("set_worship_week_open",{p_day:day,p_open:open});
    if (error) return {error:error.code==="42501"?"wwForbidden":error.message==="invalid_day"?"wwLocked":"wwError"};
    if (open) await syncBulletinWorshipDraft(day, { only: "sermon" });
    return worshipAction({day:sunday});
  } catch { return {error:"wwError"}; }
}

export async function scriptHistory(day:string,before?:number) {
  if (!isSunday(day) || (before!==undefined && !Number.isSafeInteger(before))) return null;
  const {supabase,user}=await getRequestAuth();
  if (!user) return null;
  const {data,error}=await supabase.rpc("worship_week",{p_day:day,p_history:true,p_before:before});
  return !error && data?.editor ? (data as Week).versions : null;
}

// Only share the Google metadata request. Each viewer's read and the eventual
// write must still pass through their own authenticated worship_week RPC.
const pendingSources=new Map<string,ReturnType<typeof checkWorshipSources>>();

function sharedSources(day:string,revision:number,early=false,week?:Week) {
  const nativeMusic=isNativeWorshipMusic(week?.tasks?.music) ? { tab:week?.materials?.tab } : undefined;
  const managedAds=week?.materials?.managedAds === true;
  const key=day+":"+revision+":"+early+(nativeMusic ? ":native" : "")+(managedAds ? ":managed-ads" : "");
  let request=pendingSources.get(key);
  if (!request) {
    request=checkWorshipSources(day,early,nativeMusic,managedAds).finally(()=>pendingSources.delete(key));
    pendingSources.set(key,request);
  }
  return request;
}

export async function refreshWorshipWeek(): Promise<{week:Week}|{error:MessageKey}> {
  const day=upcomingSunday(seattleDate());
  const current=await worshipAction({day});
  if ("error" in current) return current;
  const {editor,checked,sourceRevision}=current.week;
  if (!editor || process.env.ROLE_LAB_ENABLED==="true" || sourceRevision===undefined ||
    (!current.week.materials?.sheetPending && checked && Date.now()-Date.parse(checked)<5*60_000)) return current;
  if (!process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL || !process.env.GOOGLE_PRIVATE_KEY) return current;
  try {
    const materials=await sharedSources(day,sourceRevision,false,current.week);
    const {supabase,user}=await getRequestAuth();
    if (!user) return {error:"wwForbidden"};
    const {data,error}=await supabase.rpc("worship_week",{
      p_day:day,p_materials:materials,p_revision:sourceRevision,
    });
    // A manual check or another instance won. Never replay a stale snapshot.
    if (error?.message==="changed") return worshipAction({day});
    if (error || !data) return {error:error?.code==="42501"?"wwForbidden":"wwError"};
    return {week:withLinks(data)};
  } catch { return {error:"wwError"}; }
}

const rewrite = z.union([
  z.object({kind:z.literal("script"),revision:z.number().int().nonnegative().optional(),overwrite:z.boolean().optional()}).strict(),
  z.object({kind:z.enum(["start","end","greeting"]),title:z.string().max(120),body:z.string().max(5000)}).strict(),
  z.object({kind:z.literal("batch"),title:z.literal(""),body:z.literal(""),
    ids:z.array(z.string().regex(/^\d{1,5}$/)).min(1).max(12)}).strict(),
]);

export async function hostDraft(day:string,digest:string,input:Host,scope:Scope,previous:string,
  item?:z.input<typeof rewrite>, automatic=false) {
  const parsed=hostSchema.safeParse(input);
  if (day!==upcomingSunday(seattleDate()) || !parsed.success || !["start","end","all"].includes(scope)
    || typeof previous!=="string" || previous.length>30000 || (item!==undefined && !rewrite.safeParse(item).success))
    return {error:"wwError"} as const;
  const host=parsed.data;
  try {
    const {supabase,user}=await getRequestAuth();
    if (!user) return {error:"wwForbidden"} as const;
    // An explicit new generation may follow a newer approval. Pin its source
    // on the first read, then require the same version at each subsequent check.
    const revision=item?.kind==="script" ? item.revision : undefined;
    const overwrite=item?.kind==="script" && item.overwrite===true;
    if (overwrite && (revision===undefined || automatic || scope!=="all")) return {error:"wwError"} as const;
    async function allowed(pin=false): Promise<Week | null> {
      const {data,error}=await supabase.rpc("worship_week",{p_day:day});
      if (error || !data || !canDraftFromSheet(data) || ((item || automatic) && !adsConfirmed(data))) return null;
      if (pin) {
        digest=data.materials.digest;
        host.source=data.basis.script;
      }
      return data.materials.digest===digest && host.source===data.basis.script ? data : null;
    }
    const week=await allowed(revision!==undefined);
    if (!week) return {error:"wwCheckAds"} as const;
    if (revision!==undefined && revision!==(week.tasks.script?.revision ?? 0)) return {error:"wwConflict"} as const;
    const managed=Boolean(week.materials?.managedAds);
    const approved=adsConfirmed(week);
    const sheet=managed ? await effectiveAnnouncements(day) : await announcements(day);
    const verified=await allowed();
    if (sheet.digest!==digest || !verified ||
        Boolean(verified.materials?.managedAds)!==managed || adsConfirmed(verified)!==approved) return {error:"wwSheetChanged"} as const;
    if (item?.kind==="script") {
      if (revision!==undefined && revision!==(verified.tasks.script?.revision ?? 0)) return {error:"wwConflict"} as const;
      const expectedRevision=verified.tasks.script?.revision;
      const sermon=verified.sermonInfo;
      const plan=prepareScript(day,host.source,sermon,sheet.rows);
      plan.base.host.adsSource=scriptAdsSource(verified);
      const issue=scriptDraftIssue(plan.base.host,plan.base.text,sheet.rows);
      if (issue) return {error:issue} as const;
      if (plan.input.items.length>50 || JSON.stringify(plan.input).length>30000) return {error:"wwScriptLimit"} as const;
      const claim=await supabase.rpc("claim_worship_edit",{p_day:day,p_basis:host.source});
      if (claim.error) return {error:claim.error.message==="rate_limit"?"mcLimit":"wwForbidden"} as const;
      try {
        async function checkCurrent():Promise<{week:Week}|{error:"wwSheetChanged"|"wwChanged"}> {
          const refreshed=managed ? await effectiveAnnouncements(day) : await announcements(day);
          if (refreshed.digest!==digest) return {error:"wwSheetChanged"} as const;
          const latest=await allowed();
          if (!latest || Boolean(latest.materials?.managedAds)!==managed ||
              latest.sermonInfo?.title!==sermon?.title || latest.sermonInfo?.passage!==sermon?.passage ||
              latest.tasks.script?.revision!==expectedRevision) return {error:"wwChanged"} as const;
          return {week:latest};
        }
        const styleWeeks=await applyPublishedStyle(supabase,day,plan);
        const reply=await generateWorshipScript(plan.input);
        let current=await checkCurrent();
        if ("error" in current) return current;
        let review=reviewScriptReply(plan,reply,undefined,overwrite);
        if (review.issues.length) {
          // A single extra call shares the normal per-user limit. A quota
          // denial retains safe paragraphs without contacting the provider.
          const second=await supabase.rpc("claim_worship_edit",{p_day:day,p_basis:host.source});
          if (second.error && second.error.message!=="rate_limit") return {error:"wwForbidden"} as const;
          if (!second.error) {
            const items=plan.input.items.filter(row=>!review.blocks.has(Number(row.id)));
            const retry=await generateWorshipScript({...plan.input,items},!plan.sermonReady || review.greeting?"items":"greeting")
              .catch(()=>null);
            current=await checkCurrent();
            if ("error" in current) return current;
            if (retry) review=reviewScriptReply(plan,retry,review,overwrite);
          }
        }
        const latest=current.week;
        const result=assembleScript(plan,review,overwrite ? undefined : sheet.rows);
        if (!result) return {error:"mcAiCheck"} as const;
        if (overwrite && revision!==undefined) {
          // Only drafts use the direct path. Published text has its own review
          // and source checks. Never replace another editor's newer revision.
          const task=latest.tasks.script;
          const saved=await worshipAction({day,update:{
            key:"script",state:"review",revision,script:result.text,host:result.host,
            assignee:task?.assignee ?? "",note:task?.note ?? "",basis:host.source,
          }});
          if ("error" in saved) return saved;
          return {...result,styleWeeks,week:saved.week,overwritten:true as const};
        }
        return revision===undefined ? result : {...result,styleWeeks,week:withLinks(latest)};
      } catch (error) {
        return typeof error==="object" && error && "message" in error && error.message==="not_configured" ?
          {error:"mcAiUnavailable"} as const : {error:"mcAiFailed"} as const;
      }
    }
    if (item) {
      const greeting=item.kind==="greeting";
      const row=sheet.rows.find(r=>r.phase===item.kind && r.title===item.title);
      const batch = item.kind === "batch" ? polishSources(previous, host, sheet.rows, item.ids) : null;
      if (batch) {
        if (!batch.length) return {error:"mcNothingToPolish"} as const;
      } else if (greeting ? !host.title.trim() || !host.passage.trim() :
        !row || !sameFacts(row.body,item.body) || /생일|새\s*가족|명단|형제자매님들|통독|완독|수료|선교사/.test(row.title+row.body+item.body))
        return {error:"mcFacts"} as const;
      try {
        const claim=await supabase.rpc("claim_worship_edit",{p_day:day,p_basis:host.source});
        if (claim.error) return {error:claim.error.message==="rate_limit"?"mcLimit":"wwForbidden"} as const;
        if (batch) {
          const suggestions = await rewriteWorshipBatch({ day, instructions: host.instructions, items: batch });
          const text = applyPolish(previous, host, batch, suggestions);
          if (!text) return {error:"mcFacts"} as const;
          if (!await allowed()) return {error:"wwForbidden"} as const;
          return {text,canRetain:false} as const;
        }
        const result=await rewriteWorshipItem({day,kind:item.kind,instructions:host.instructions,
          ...(greeting ? {title:host.title,passage:host.passage} : {source:row,current:item.body})});
        const text=result.text.trim();
        if (!text || incomplete.test(text) || result.warnings.length || text.includes("\n\n") ||
          (greeting ? text.length>150 || /[\n[\]']/.test(text) : text.length>5000 || !sameFacts(item.body,text)))
          return {error:"mcFacts"} as const;
        if (!await allowed()) return {error:"wwForbidden"} as const;
        return {text} as const;
      } catch { return {error:"mcAiError"} as const; }
    }
    const inputFields=automatic ? {...hostFields(day,verified.sermonInfo),source:host.source} : host;
    const draft=draftFromAnnouncements(sheet.rows,inputFields,scope,previous,approved);
    if (scope==="all") draft.host.adsSource=scriptAdsSource(verified);
    if (!draft.text || draft.text.length>30000) return {error:"wwScriptError"} as const;
    return draft;
  } catch (error) {
    return {error:sheetErrorLabel(error instanceof WorshipSheetError?error.issue:undefined)} as const;
  }
}
