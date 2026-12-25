import { renderAccess } from "@/lib/supabase/individual-access";
import { redirect } from "next/navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { canManageBulletin } from "@/lib/bulletin";
import { seattleDate } from "@/lib/prayer-meetings";
import { SermonManager } from "@/components/sermon-manager";
import { listSermons } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 180;
export default async function Page() {
  const { supabase, user } = await getRequestAuth();
  if (!user) redirect("/");
  const member = await getRenderMemberRow(supabase, user.id);
  if (member.error || (!canManageBulletin(member.data) && !(await renderAccess()).includes("sermons"))) redirect("/");
  const result = await listSermons();
  return <main className="main-content"><SermonManager initial={result.sermons} loadError={result.error} today={seattleDate()} /></main>;
}
