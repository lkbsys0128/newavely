import { redirect } from "next/navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { canManageBulletin } from "@/lib/bulletin";
import { seattleDate } from "@/lib/prayer-meetings";
import { SermonManager } from "@/components/sermon-manager";
import { listSermons } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 180;
export default async function Page() {
  const { supabase, user } = await getRequestAuth();
  if (!user) redirect("/");
  const member = await supabase.from("members").select("role,status").eq("auth_user_id", user.id).maybeSingle();
  if (member.error || !canManageBulletin(member.data)) redirect("/");
  const result = await listSermons();
  return <main className="main-content"><SermonManager initial={result.sermons} loadError={result.error} today={seattleDate()} /></main>;
}
