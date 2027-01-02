import "server-only";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import type { SermonPdfRow } from "@/lib/sermon-originals";
import { readSlideSource } from "./announcements/slide-action";
import { listTeamProjects, type TeamCopy } from "./announcements/project-archive";
import { archiveEnabled } from "./announcements/archive-settings";

export type MaterialFiles = {
  sermon: Pick<SermonPdfRow, "id" | "version" | "day" | "kind"> | null;
  sermonFailed: boolean;
  deck: { revision: number; copy: TeamCopy } | null;
  deckFailed: boolean;
};

// Exact Sunday, manuscript only; the existing RPC and private bucket enforce
// the caller's permissions. Do not derive an original from Drive slide status.
export async function readMaterialFiles(day: string, confirmed: boolean, studio: boolean): Promise<MaterialFiles> {
  const sermon = async () => {
    try {
      const { supabase, user } = await getRequestAuth();
      if (!user) return { sermon: null, sermonFailed: true };
      const { data, error } = await supabase.rpc("list_sermon_pdfs")
        .select("id,version,day,kind").eq("day", day).eq("kind", "manuscript").limit(1);
      return { sermon: error ? null : ((Array.isArray(data) ? data[0] as MaterialFiles["sermon"] | undefined : undefined) ?? null), sermonFailed: !!error };
    } catch { return { sermon: null, sermonFailed: true }; }
  };
  const deck = async () => {
    if (!confirmed || !studio || !archiveEnabled()) return { deck: null, deckFailed: false };
    try {
      const source = await readSlideSource(day);
      if (!source?.approved || !source.approvedAt) return { deck: null, deckFailed: false };
      const result = await listTeamProjects(day, source.revision);
      if (result.status !== "ok") return { deck: null, deckFailed: true };
      return { deck: result.value[0] ? { revision: source.revision, copy: result.value[0] } : null, deckFailed: false };
    } catch { return { deck: null, deckFailed: true }; }
  };
  const [pdf, slides] = await Promise.all([sermon(), deck()]);
  return { ...pdf, ...slides };
}
