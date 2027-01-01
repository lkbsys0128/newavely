import type { SupabaseClient } from "@supabase/supabase-js";
import type { Member } from "@/lib/types";
import type { ParticipationKind, ParticipationRevision } from "@/lib/member-participation";

type Row = { member_id: string; revision: number; effective_from: string; kind: ParticipationKind; season_start: string | null; season_end: string | null };
export async function getParticipationHistory(supabase: SupabaseClient, memberId?: string): Promise<Map<string, ParticipationRevision[]> | null> {
  const rows = new Map<string, ParticipationRevision[]>();
  const limit = 500;
  let before: number | undefined;
  while (true) {
    let query = supabase.from("member_participation_history").select("member_id,revision,effective_from,kind,season_start,season_end")
      .order("revision", { ascending: false }).limit(limit);
    if (memberId) query = query.eq("member_id", memberId);
    if (before !== undefined) query = query.lt("revision", before);
    const { data, error } = await query;
    // Code may reach Preview before its reviewed migration. Do not expose the edit controls yet.
    if (before === undefined && (error?.code === "42P01" || error?.code === "PGRST205")) return null;
    if (error) throw error;
    const page = (data ?? []) as Row[];
    for (const row of page) {
      const history = rows.get(row.member_id) ?? [];
      history.push({ revision: row.revision, effectiveFrom: row.effective_from, kind: row.kind, seasonStart: row.season_start, seasonEnd: row.season_end });
      rows.set(row.member_id, history);
    }
    if (page.length < limit) return rows;
    before = page[page.length - 1].revision;
  }
}
export function attachParticipation(members: Member[], rows: Map<string, ParticipationRevision[]> | null): Member[] {
  if (!rows) return members;
  return members.map(member => ({ ...member, participationHistory: rows.get(member.id) ?? [] }));
}
