"use server";

import { proposeStudioDesign } from "@/lib/bulletin-generation-server";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { announcementRows } from "@/lib/announcements";
import { prepareSlides } from "./slide-design";
import { checkSlideApproval, readSlideSource } from "./slide-action";
import { brief, accepts, moods, type Mood, type Plan } from "./design-ideas";

type Result = {plan: Plan} | {error: "changed"|"denied"|"offline"|"limit"};
export async function requestDesign(day:string, revision:number, index:number, mood:Mood):Promise<Result> {
  if (!moods.includes(mood) || !Number.isSafeInteger(index) || index<0 || index>=50 ||
    !Number.isSafeInteger(revision) || revision<1 || roleLabBlocksExternalEffects(process.env)) return {error:"denied"};
  try {
    const source=await readSlideSource(day);
    if (!source?.approved || !source.approvedAt || source.revision!==revision) return {error:"changed"};
    const row=prepareSlides(announcementRows.parse(source.rows),day)[index];
    if (!row) return {error:"changed"};
    if (process.env.BULLETIN_AI_ENABLED!=="true" || !process.env.OPENAI_API_KEY || !process.env.BULLETIN_AI_MODEL)
      return {error:"offline"};
    const {supabase}=await getRequestAuth();
    const {data:week,error}=await supabase.rpc("worship_week",{p_day:day});
    if (error || !week?.canImport || !week.basis?.script) return {error:"denied"};
    const claim=await supabase.rpc("claim_worship_edit",{p_day:day,p_basis:week.basis.script});
    if (claim.error) return {error:claim.error.message==="rate_limit"?"limit":"denied"};
    if (await checkSlideApproval(day,revision)!=="ok") return {error:"changed"};
    const input=brief(row,mood);
    const plan=await proposeStudioDesign(input);
    if (!accepts(input,plan)) return {error:"offline"};
    if (await checkSlideApproval(day,revision)!=="ok") return {error:"changed"};
    return {plan};
  } catch {return {error:"offline"};}
}
