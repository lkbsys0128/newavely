"use server";

import { proposeSlideCopy } from "@/lib/bulletin-generation-server";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { sameFacts, incomplete } from "@/lib/worship-mc";
import { announcementRows } from "@/lib/announcements";
import { prepareSlides } from "./slide-design";
import { checkSlideApproval, readSlideSource } from "./slide-action";

type Failure = "changed" | "private" | "denied" | "limit" | "offline" | "facts";
const sensitive = /https?:|www\.|@|교적부|개인적|기도\s*제목|환우|목장원|성도님|형제님|자매님|내부용|구두\s*전용|명단|새가족\s*(환영|소개)|송별|생일|전출|연락처|전화번호|\d{3}[- .]?\d{3,4}[- .]?\d{4}/i;
const conditions = /취소|연기|미정|변경|제외|금지|불가|필수|선착순|마감|무료|유료|신청|대상|주일|매주|오늘|본당|로비|교육관|빌딩|예배\s*[전후]|[₩$]|\b(?:free|deadline|am|pm)\b/gi;
function markers(value:string) {
  return (value.match(conditions) ?? []).map(v=>v.toLowerCase().replace(/\s/g,"")).join("|");
}

// Never proxy arbitrary operator input. Resolve the same sorted row server-side
// and use the existing per-user worship AI permission, audit and hourly limit.
export async function suggestSlideCopy(day:string, revision:number, index:number, lines:number):
  Promise<{body:string} | {error:Failure}> {
  if (!Number.isSafeInteger(index) || index<0 || index>=50 || !Number.isSafeInteger(revision) ||
      revision<1 || ![2,3,4].includes(lines)) return {error:"denied"};
  try {
    const source = await readSlideSource(day);
    if (!source?.approved || !source.approvedAt || source.revision !== revision) return {error:"changed"};
    const slide = prepareSlides(announcementRows.parse(source.rows),day)[index];
    if (!slide) return {error:"changed"};
    const {title,body} = slide;
    if (sensitive.test(title+" "+body) || ["flowers","birthday","letter"].includes(slide.theme)) return {error:"private"};
    if (process.env.BULLETIN_AI_ENABLED !== "true" || !process.env.OPENAI_API_KEY || !process.env.BULLETIN_AI_MODEL)
      return {error:"offline"};
    const { supabase } = await getRequestAuth();
    const {data:week,error} = await supabase.rpc("worship_week",{p_day:day});
    if (error || !week?.canImport || !week.basis?.script) return {error:"denied"};
    const claim = await supabase.rpc("claim_worship_edit",{p_day:day,p_basis:week.basis.script});
    if (claim.error) return {error:claim.error.message==="rate_limit"?"limit":"denied"};
    if (await checkSlideApproval(day,revision)!=="ok") return {error:"changed"};
    const result = await proposeSlideCopy({title,body,lines});
    const candidate = result.body.trim();
    if (!candidate || candidate.length>600 || candidate.split(/\r?\n/).length>lines || result.warnings.length || sensitive.test(candidate) ||
        incomplete.test(candidate) || !sameFacts(body,candidate) || markers(body)!==markers(candidate))
      return {error:"facts"};
    if (await checkSlideApproval(day,revision)!=="ok") return {error:"changed"};
    return {body:candidate};
  } catch { return {error:"offline"}; }
}
