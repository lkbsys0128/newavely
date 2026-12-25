import "server-only";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isRegisteredMember } from "./registration-access";
import { isSunday } from "./weekly-worship";
import { diagnoseWorshipSources } from "./worship-sources";

// The worship RPC also grants editing to ministry leads. Source names are
// restricted to registered admins, even when the link is opened directly.
export async function worshipDiagnostics(day:string, editor:boolean, requested:boolean) {
  if (!editor || !isSunday(day) || process.env.ROLE_LAB_ENABLED==="true") return null;
  const {supabase,user,error}=await getRequestAuth();
  if (!user || error) return null;
  const member=await getRenderMemberRow(supabase,user.id);
  if (member.error || !member.data || !isRegisteredMember(member.data)) return null;
  if (member.data.role!=="admin" && member.data.role!=="owner") return null;
  return {report:requested ? await diagnoseWorshipSources(day) : null};
}
