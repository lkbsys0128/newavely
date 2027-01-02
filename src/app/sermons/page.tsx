import { SermonDownloads } from "@/components/sermon-downloads";
import { teamPdfKinds, type SermonPdfRow } from "@/lib/sermon-originals";
import { isRegisteredMember } from "@/lib/registration-access";
import { myWorshipAccess } from "@/lib/supabase/worship-team-access";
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
  if (member.error || !isRegisteredMember(member.data)) redirect("/");
  const { date } = await searchParams;
  const day = typeof date === "string" && isSunday(date) ? date : undefined;
  if (!canManageBulletin(member.data) && !(await renderAccess()).includes("sermons")) {
    const kinds = teamPdfKinds((await myWorshipAccess())?.teams ?? []);
    if (!kinds.length) redirect("/");
    // Never load the editor, drafts or the full sermon text for download-only members.
    const { data, error } = await supabase.rpc("list_sermon_pdfs");
    const rows = (data as SermonPdfRow[] | null) ?? [];
    return <main className="main-content"><SermonDownloads key={day} day={day} kinds={kinds}
      files={rows.filter(file => kinds.includes(file.kind))} failed={!!error} /></main>;
  }
  const [result, requested] = await Promise.all([listSermons(), day ? getSermonForWorshipDate(day) : null]);
  // Read only availability for the visible library, with the same grants as team downloads.
  const readyIds = result.sermons.filter(item => item.state === "ready").map(item => item.id);
  const pdfs = readyIds.length
    ? await supabase.rpc("list_sermon_pdfs").select("id,version,kind").in("id", readyIds)
    : { data: [], error: null };
  const files = (pdfs.data ?? []) as Pick<SermonPdfRow, "id" | "version" | "kind">[];
  const library = result.sermons.map(item => ({
    ...item,
    originals: item.state === "ready" && !pdfs.error
      ? files.filter(file => file.id === item.id && file.version === item.version).map(file => file.kind)
      : undefined,
  }));
  return <main className="main-content">
    <SermonManager key={day} initial={library} pdfLoadError={!!pdfs.error} worshipDate={day} initialSermon={requested?.sermon}
      loadError={result.error || Boolean(requested?.error)} today={seattleDate()} />
  </main>;
}
