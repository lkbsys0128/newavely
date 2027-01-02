"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { validBulletinDate } from "@/lib/bulletin";
import { isSunday } from "@/lib/weekly-worship";
import { sermonInputSchema, sermonReady, type Sermon } from "@/lib/sermons";
import type { GenerationCandidate } from "@/lib/bulletin-generation";
import { editor, prepareBulletinCandidate } from "@/lib/bulletin-preparation";
import { syncBulletinWorshipDraft } from "@/lib/bulletin-worship-sync-server";

export async function listSermons() {
  try {
    const supabase = await editor(true);
    const result = await supabase.from("sermon_materials").select("id,version,state,updated_at,date:data->>date,title:data->>title,preacher:data->>preacher").order("updated_at", { ascending: false }).limit(100);
    if (result.error) throw result.error;
    return { sermons: result.data as unknown as SermonSummary[], error: false };
  } catch { return { sermons: [] as SermonSummary[], error: true }; }
}
export type SermonSummary = { id: string; version: number; state: "draft" | "ready"; date: string; title: string; preacher: string; updated_at: string };
export async function getSermon(id: string) {
  try { const supabase = await editor(true); z.string().uuid().parse(id);
    const result = await supabase.from("sermon_materials").select("*").eq("id", id).single();
    if (result.error) throw result.error;
    sermonInputSchema.parse(result.data.data);
    return { sermon: result.data as Sermon };
  } catch { return { error: "sermonLoadFailed" as const }; }
}
export async function getSermonForWorshipDate(day: string) {
  if (!isSunday(day)) return { error: "sermonLoadFailed" as const };
  try {
    const supabase = await editor(true);
    const { data, error } = await supabase.from("sermon_materials").select("*").eq("data->>date", day)
      .order("state", { ascending: false }).order("updated_at", { ascending: false }).order("id")
      .limit(1).maybeSingle();
    if (error) throw error;
    if (!data) return { sermon: null };
    sermonInputSchema.parse(data.data);
    return { sermon: data as Sermon };
  } catch { return { error: "sermonLoadFailed" as const }; }
}
export async function saveSermon(input: unknown) {
  try {
    const supabase = await editor(true);
    const value = z.object({ id: z.string().uuid().nullable(), version: z.number().int().min(0), state: z.enum(["draft", "ready"]), data: sermonInputSchema }).strict().parse(input);
    if (value.state === "ready" && !sermonReady(value.data)) return { error: "sermonIncomplete" as const };
    const result = await supabase.rpc("save_sermon_material", { p_id: value.id, p_version: value.version, p_state: value.state, p_data: value.data });
    if (result.error) return { error: result.error.code === "40001" ? "sermonConflict" as const : "sermonSaveFailed" as const };
    revalidatePath("/sermons");
    revalidatePath("/worship");
    const sync = value.state === "ready"
      ? await syncBulletinWorshipDraft(value.data.date, { only: "sermon" }) : undefined;
    return { sermon: result.data as Sermon,
      syncDeferred: sync && "error" in sync && (sync.error === "unavailable" || sync.error === "stale") };
  } catch { return { error: "sermonSaveFailed" as const }; }
}
export async function prepareBulletinPart(input: unknown) {
  return prepareBulletinCandidate(input);
}
export async function cancelBulletinPart(id: string) {
  try { const supabase = await editor(); z.string().uuid().parse(id);
    const result = await supabase.rpc("finish_bulletin_generation", { p_id: id, p_state: "cancelled", p_result: null, p_usage: null });
    return { ok: !result.error && Boolean(result.data) };
  } catch { return { ok: false }; }
}
export async function getPreparedBulletinParts(sermonId: string, version: number, date: string) {
  try {
    const supabase = await editor(); z.string().uuid().parse(sermonId); z.number().int().positive().parse(version);
    if (!validBulletinDate(date)) throw new Error("invalid_date");
    const result = await supabase.from("bulletin_generation_runs").select("result").eq("state", "completed")
      .contains("result", { context: { sermonId, version, date } }).order("created_at", { ascending: false }).limit(12);
    if (result.error) throw result.error;
    return { candidates: result.data.map(row => row.result as GenerationCandidate) };
  } catch { return { candidates: [] as GenerationCandidate[] }; }
}
