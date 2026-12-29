import { renderAccess } from "@/lib/supabase/individual-access";
import { isSunday } from "@/lib/weekly-worship";
import { redirect } from "next/navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { canManageBulletin } from "@/lib/bulletin";
import { seattleDate } from "@/lib/prayer-meetings";
import { SermonManager } from "@/components/sermon-manager";
import { getSermonForWorshipDate, listSermons } from "./actions";

export const dynamic = "force-dynamic";
export const maxDuration = 180;
export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const { supabase, user } = await getRequestAuth();
  if (!user) redirect("/");
  const member = await getRenderMemberRow(supabase, user.id);
  if (member.error || (!canManageBulletin(member.data) && !(await renderAccess()).includes("sermons"))) redirect("/");
  const { date } = await searchParams;
  const day = typeof date === "string" && isSunday(date) ? date : undefined;
  const [result, requested] = await Promise.all([listSermons(), day ? getSermonForWorshipDate(day) : null]);
  return <main className="main-content">
    <SermonManager key={day} initial={result.sermons} worshipDate={day} initialSermon={requested?.sermon}
      loadError={result.error || Boolean(requested?.error)} today={seattleDate()} />
  </main>;
}
