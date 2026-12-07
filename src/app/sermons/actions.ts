"use server";

import { createHash } from "node:crypto";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { canManageBulletin, validBulletinDate } from "@/lib/bulletin";
import { sermonInputSchema, sermonReady, type Sermon } from "@/lib/sermons";
import { generationKind, bulletinGenerationInput, parseBulletinGeneration, type GenerationCandidate } from "@/lib/bulletin-generation";
import { generateBulletinPart } from "@/lib/bulletin-generation-server";
import { allAnnouncementRows } from "@/lib/bulletin-announcements";
import { loadBulletinAnnouncements } from "@/app/bulletin/actions";

async function editor() {
  const { supabase, user } = await getRequestAuth();
  if (!user) throw new Error("forbidden");
  const member = await supabase.from("members").select("role,status").eq("auth_user_id", user.id).maybeSingle();
  if (member.error || !canManageBulletin(member.data)) throw new Error("forbidden");
  return supabase;
}
export async function listSermons() {
  try {
    const supabase = await editor();
    const result = await supabase.from("sermon_materials").select("id,version,state,updated_at,date:data->>date,title:data->>title,preacher:data->>preacher").order("updated_at", { ascending: false }).limit(100);
    if (result.error) throw result.error;
    return { sermons: result.data as unknown as SermonSummary[], error: false };
  } catch { return { sermons: [] as SermonSummary[], error: true }; }
}
export type SermonSummary = { id: string; version: number; state: "draft" | "ready"; date: string; title: string; preacher: string; updated_at: string };
export async function getSermon(id: string) {
  try { const supabase = await editor(); z.string().uuid().parse(id);
    const result = await supabase.from("sermon_materials").select("*").eq("id", id).single();
    if (result.error) throw result.error;
    sermonInputSchema.parse(result.data.data);
    return { sermon: result.data as Sermon };
  } catch { return { error: "sermonLoadFailed" as const }; }
}
export async function saveSermon(input: unknown) {
  try {
    const supabase = await editor();
    const value = z.object({ id: z.string().uuid().nullable(), version: z.number().int().min(0), state: z.enum(["draft", "ready"]), data: sermonInputSchema }).strict().parse(input);
    if (value.state === "ready" && !sermonReady(value.data)) return { error: "sermonIncomplete" as const };
    const result = await supabase.rpc("save_sermon_material", { p_id: value.id, p_version: value.version, p_state: value.state, p_data: value.data });
    if (result.error) return { error: result.error.code === "40001" ? "sermonConflict" as const : "sermonSaveFailed" as const };
    revalidatePath("/sermons");
    return { sermon: result.data as Sermon };
  } catch { return { error: "sermonSaveFailed" as const }; }
}
export async function prepareBulletinPart(input: unknown): Promise<{ candidate?: GenerationCandidate; error?: "sermonGenerateFailed" | "sermonAiUnavailable" | "sermonConflict" }> {
  let id: string | undefined;
  try {
    const supabase = await editor();
    const value = z.object({ id: z.string().uuid(), sermonId: z.string().uuid(), version: z.number().int().positive(), date: z.string().refine(validBulletinDate), kind: generationKind }).strict().parse(input);
    if (process.env.BULLETIN_AI_ENABLED !== "true" || !process.env.BULLETIN_AI_MODEL || !process.env.OPENAI_API_KEY) return { error: "sermonAiUnavailable" };
    const source = await supabase.from("sermon_materials").select("*").eq("id", value.sermonId).single();
    if (source.error || source.data.version !== value.version || source.data.state !== "ready") return { error: "sermonConflict" };
    const sermon = source.data as Sermon;
    const sheet = value.kind === "announcements" ? await loadBulletinAnnouncements() : null;
    if (sheet && !sheet.data) throw new Error("sheet_failed");
    const rows = sheet?.data ? allAnnouncementRows(sheet.data) : [];
    const payload = bulletinGenerationInput(value.kind, sermon, value.date, rows);
    if (Buffer.byteLength(JSON.stringify(payload)) > 190000) throw new Error("input_too_large");
    const fingerprint = createHash("sha256").update(JSON.stringify({ value: { ...value, id: undefined }, payload })).digest("hex");
    const claim = await supabase.rpc("claim_bulletin_generation", { p_id: value.id, p_fingerprint: fingerprint, p_snapshot: payload });
    if (claim.error) throw claim.error;
    if (!claim.data.claimed) return claim.data.state === "completed" ? { candidate: claim.data.result as GenerationCandidate } : { error: "sermonGenerateFailed" };
    id = value.id;
    const generated = await generateBulletinPart(value.kind, payload);
    const candidate = parseBulletinGeneration(value.kind, generated.raw, rows);
    candidate.context = { sermonId: value.sermonId, version: value.version, date: value.date };
    candidate.preparedAt = new Date().toISOString();
    if (sheet?.data) candidate.warnings.push(...sheet.data.warnings);
    const current = await supabase.from("sermon_materials").select("version,state").eq("id", value.sermonId).single();
    if (current.error || current.data.version !== value.version || current.data.state !== "ready") throw new Error("source_changed");
    const finish = await supabase.rpc("finish_bulletin_generation", { p_id: id, p_state: "completed", p_result: candidate, p_usage: generated.usage });
    if (finish.error || !finish.data) throw new Error("finish_failed");
    return { candidate };
  } catch {
    if (id) { try { const supabase = await editor(); await supabase.rpc("finish_bulletin_generation", { p_id: id, p_state: "failed", p_result: null, p_usage: null }); } catch {} }
    return { error: "sermonGenerateFailed" };
  }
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
