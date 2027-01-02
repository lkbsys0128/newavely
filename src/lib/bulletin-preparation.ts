import "server-only";
import { createHash } from "node:crypto";
import { z } from "zod";
import { readIndividualAccess } from "@/lib/supabase/individual-access";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { canManageBulletin, validBulletinDate } from "@/lib/bulletin";
import type { Sermon } from "@/lib/sermons";
import { generationKind, bulletinGenerationInput, parseBulletinGeneration, type GenerationCandidate } from "@/lib/bulletin-generation";
import { generateBulletinPart } from "@/lib/bulletin-generation-server";
import { allAnnouncementRows } from "@/lib/bulletin-announcements";
import { readManagedAnnouncementSnapshot } from "@/lib/supabase/announcement-snapshot";
import { isSunday } from "@/lib/weekly-worship";
import { generationErrorCode, generationErrorMessages } from "@/lib/bulletin-generation-errors";
import type { BulletinRow } from "@/lib/bulletin-content";
import type { BulletinStage } from "@/lib/ai-generation-progress";
import type { BulletinPreparationResult } from "@/lib/bulletin-progress-client";

export async function editor(materialsOnly = false) {
  const { supabase, user } = await getRequestAuth();
  if (!user) throw new Error("forbidden");
  const member = await supabase.from("members").select("role,status").eq("auth_user_id", user.id).maybeSingle();
  if (member.error || (!canManageBulletin(member.data) && !(materialsOnly && (await readIndividualAccess(supabase)).includes("sermons")))) throw new Error("forbidden");
  return supabase;
}
export async function prepareBulletinCandidate(input: unknown, report?: (stage: BulletinStage) => void): Promise<BulletinPreparationResult> {
  let id: string | undefined;
  let requestId: string | undefined;
  let usage: unknown = null;
  let stage = "input";
  try {
    report?.("input");
    const supabase = await editor();
    const value = z.object({
      id: z.string().uuid(), date: z.string().refine(validBulletinDate), kind: generationKind,
      sermonId: z.string().uuid().optional(), version: z.number().int().positive().optional(),
      announcementDigest: z.string().regex(/^[a-f0-9]{64}$/).optional(),
    }).strict().refine(value => value.kind === "announcements"
      ? isSunday(value.date) && value.announcementDigest && !value.sermonId && !value.version
      : value.sermonId && value.version && !value.announcementDigest).parse(input);
    requestId = value.id;
    if (process.env.BULLETIN_AI_ENABLED !== "true" || !process.env.BULLETIN_AI_MODEL || !process.env.OPENAI_API_KEY) return { error: "sermonAiUnavailable" };
    let sermon: Sermon | undefined;
    let rows: BulletinRow[] = [];
    if (value.kind === "announcements") {
      stage = "announcements";
      const approved = await readManagedAnnouncementSnapshot(value.date);
      if (!approved?.approved || approved.digest !== value.announcementDigest) return { error: "bulletinAdsChanged" };
      rows = allAnnouncementRows(approved.parsed);
      if (!rows.length) return { error: "bulletinAdsEmpty" };
    } else {
      const source = await supabase.from("sermon_materials").select("*").eq("id", value.sermonId!).single();
      if (source.error || source.data.version !== value.version || source.data.state !== "ready") return { error: "sermonConflict" };
      sermon = source.data as Sermon;
    }
    const payload = value.kind === "announcements" ? { date: value.date, announcements: rows.map(({ id, title, body, url }) => ({ id, title, body, url })) } : bulletinGenerationInput(value.kind, sermon!, value.date, rows);
    if (Buffer.byteLength(JSON.stringify(payload)) > 190000) throw new Error("input_too_large");
    const fingerprint = createHash("sha256").update(JSON.stringify({ value: { ...value, id: undefined }, payload })).digest("hex");
    stage = "claim";
    const claim = await supabase.rpc("claim_bulletin_generation", { p_id: value.id, p_fingerprint: fingerprint, p_snapshot: payload });
    if (claim.error) throw claim.error;
    if (!claim.data.claimed) return claim.data.state === "completed" ? { candidate: claim.data.result as GenerationCandidate } : { error: claim.data.state === "running" ? "bulletinAiRunning" : "sermonGenerateFailed", requestId };
    id = value.id;
    stage = "provider";
    report?.("provider");
    const generated = await generateBulletinPart(value.kind, payload);
    usage = generated.usage;
    stage = "validation";
    report?.("validation");
    const candidate = parseBulletinGeneration(value.kind, generated.raw, rows, sermon?.data);
    candidate.context = { sermonId: value.sermonId, version: value.version, date: value.date };
    candidate.preparedAt = new Date().toISOString();
    if (value.kind === "announcements") {
      const current = await readManagedAnnouncementSnapshot(value.date);
      if (!current?.approved || current.digest !== value.announcementDigest) throw new Error("announcements_changed");
    }
    if (sermon) {
      const current = await supabase.from("sermon_materials").select("version,state").eq("id", sermon.id).single();
      if (current.error || current.data.version !== value.version || current.data.state !== "ready") throw new Error("source_changed");
    }
    stage = "save_candidate";
    report?.("save");
    const finish = await supabase.rpc("finish_bulletin_generation", { p_id: id, p_state: "completed", p_result: candidate, p_usage: generated.usage });
    if (finish.error || !finish.data) throw new Error("finish_failed");
    return { candidate };
  } catch (error) {
    const code = generationErrorCode(error);
    console.error("bulletin_generation_failed", { requestId, stage, code });
    if (id) { try { const supabase = await editor(); await supabase.rpc("finish_bulletin_generation", { p_id: id, p_state: "failed", p_result: null, p_usage: usage }); } catch {} }
    return { error: generationErrorMessages[code], requestId };
  }
}
