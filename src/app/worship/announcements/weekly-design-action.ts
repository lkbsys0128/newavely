"use server";

import { proposeStudioWeek } from "@/lib/bulletin-generation-server";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { announcementRows } from "@/lib/announcements";
import { isSunday, type Week } from "@/lib/weekly-worship";
import { adsConfirmed, scriptSource } from "@/lib/worship-materials";
import { readSlideSource } from "./slide-action";
import { prepareSlides } from "./slide-design";
import { accepts, brief, type Plan } from "./design-ideas";

type Result={plans:Plan[]} | {error:"denied"|"changed"|"limit"|"offline"};

// Only a day, version and confirmation flag cross the server boundary. The actual slides, local
// edits, QR targets and photos are never accepted as generation parameters.
export async function requestWeeklyDesign(day:string,revision:number,confirmed:boolean):Promise<Result>{
  if(typeof day!=="string" || !isSunday(day) || !Number.isSafeInteger(revision) || revision<1 ||
    typeof confirmed!=="boolean" || roleLabBlocksExternalEffects(process.env))return {error:"denied"};
  try {
    const read=async()=>{
      const data=await readSlideSource(day);
      // Reopened drafts retain the previous edition’s approval timestamp.
      return data?.day===day && data.revision===revision && data.approved===confirmed &&
        (!confirmed || Boolean(data.approvedAt)) ? data : null;
    };
    const source=await read();
    if(!source)return {error:"changed"};
    const slides=prepareSlides(announcementRows.parse(source.rows),day);
    if(!slides.length)return {error:"changed"};
    if(process.env.BULLETIN_AI_ENABLED!=="true" || !process.env.OPENAI_API_KEY || !process.env.BULLETIN_AI_MODEL)
      return {error:"offline"};
    const {supabase}=await getRequestAuth();
    const {data,error}=await supabase.rpc("worship_week",{p_day:day});
    const week:Week=data;
    if(error || week?.day!==day || !week.canImport || !week.basis?.script ||
      (!confirmed && (!week.editor || !week.materials?.managedAds)))return {error:"denied"};
    if(adsConfirmed(week)!==confirmed)return {error:"changed"};
    const claim=confirmed
      ? await supabase.rpc("claim_worship_edit",{p_day:day,p_basis:week.basis.script})
      : await supabase.rpc("claim_worship_draft_edit",{p_day:day,p_source:scriptSource(week),p_revision:week.tasks.script?.revision??0});
    if(claim.error)return {error:claim.error.message==="rate_limit"?"limit":"denied"};
    const unchanged=async()=>{
      const latest=await read();
      return latest && latest.approvedAt===source.approvedAt && JSON.stringify(latest.rows)===JSON.stringify(source.rows);
    };
    if(!await unchanged())return {error:"changed"};
    const cues=slides.map(s=>brief(s,"auto"));
    const plans=await proposeStudioWeek(cues);
    if(!await unchanged())return {error:"changed"};
    if(plans.length!==cues.length || !cues.every((c,i)=>plans[i] && accepts(c,plans[i])))return {error:"offline"};
    return {plans};
  }catch(e){
    return {error:e instanceof Error && ["quota","rate_limit"].includes(e.message)?"limit":"offline"};
  }
}
