"use server";

import { revalidatePath } from "next/cache";
import { editor } from "@/lib/bulletin-preparation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import { generateBulletinPart } from "@/lib/bulletin-generation-server";
import { bulletinGenerationInput, parseBulletinGeneration } from "@/lib/bulletin-generation";
import { generationErrorCode, generationErrorMessages } from "@/lib/bulletin-generation-errors";
import type { BulletinSyncSnapshot } from "@/lib/bulletin-worship-sync-server";
import type { BulletinSyncHistory, SermonSubmission } from "@/lib/bulletin-worship-sync";
import { validBulletinContent, type BulletinContent } from "@/lib/bulletin-content";
import { digest, planSermonDraft } from "@/lib/sermon-draft";
import { reviewSermonPair } from "@/lib/sermon-submission";
import type { Sermon } from "@/lib/sermons";
import type { MessageKey } from "@/lib/i18n";
import type { SermonSummary } from "./actions";

type Result = { error?: MessageKey; saved?: SermonSummary };

// Never send a privileged draft, the AI output, or the private sync history back to the uploader.
export async function submitSermonPair(input: unknown): Promise<Result> {
  let saved: SermonSummary | undefined;
  try {
    const client = await editor(true);
    const { user } = await getRequestAuth();
    if (!user) return { error: "pairForbidden" };
    const review = reviewSermonPair(input);
    if (!review.data) return { error: review.error };
    const data = review.data;
    if (Buffer.byteLength(JSON.stringify(data)) > 190000) return { error: "pairTooLarge" };
    if (roleLabBlocksExternalEffects(process.env) || process.env.BULLETIN_AI_ENABLED !== "true" ||
        !process.env.OPENAI_API_KEY || !process.env.BULLETIN_AI_MODEL) return { error: "sermonAiUnavailable" };

    const db = createServiceRoleClient();
    const day = data.date;
    async function read(): Promise<BulletinSyncSnapshot | null> {
      const result = await db.rpc("read_bulletin_worship_sync", { p_day: day });
      if (result.error) throw new Error("sync_read");
      return result.data;
    }
    const before = await read();
    if (!before) return { error: "pairClosed" };
    const prior = before.history?.entries ?? {};
    const draft = before.draft?.content ?? null;
    if (before.draft?.imageOnly || (draft && !validBulletinContent(draft))) return { error: "pairConflict" };
    const plan = planSermonDraft(draft, prior, data);
    if (!plan) return { error: "pairConflict" };
    const rowId = plan.entries.sermon.rowId;
    const fingerprint = digest(data);
    const last = prior.sermonPair?.submission;
    const now = Date.now();
    const attempts = (last?.attempts ?? []).filter(item => now - item.at < 3600000);
    if (attempts.some(item => item.state === "running" && now - item.at < 180000)) return { error: "bulletinAiRunning" };

    const source = before.source.sermon;
    let sermon: Sermon | undefined;
    if (source) {
      const current = await client.from("sermon_materials").select("*").eq("id", source.id).single();
      if (current.error || current.data?.version !== source.version || current.data.state !== "ready") return { error: "sermonConflict" };
      if (digest(current.data.data) === fingerprint) sermon = current.data as Sermon;
    }
    if (sermon && last?.completed === fingerprint && draft?.sermonSource?.id === sermon.id &&
        draft.sermonSource.version === sermon.version) {
      // An interrupted PDF upload can resume without another generation or write.
      return { saved: { id: sermon.id, version: sermon.version, updated_at: sermon.updated_at,
        state: sermon.state, date: day, title: data.title, preacher: data.preacher } };
    }
    // One pair uses two provider calls. Bound attempts across all submitters for this Sunday.
    if (attempts.length >= 6) return { error: "bulletinAiRateLimit" };
    if (!sermon) {
      const result = await client.rpc("save_sermon_material", { p_id: null, p_version: 0, p_state: "ready", p_data: data });
      if (result.error || !result.data) return { error: "sermonSaveFailed" };
      sermon = result.data as Sermon;
      revalidatePath("/sermons");
      revalidatePath("/worship");
    }
    saved = { id: sermon.id, version: sermon.version, updated_at: sermon.updated_at, state: sermon.state,
      date: day, title: data.title, preacher: data.preacher };
    const snapshot = await read();
    if (!snapshot || snapshot.source.sermon?.id !== sermon.id || snapshot.source.sermon.version !== sermon.version ||
        before.draft?.version !== snapshot.draft?.version || before.history?.revision !== snapshot.history?.revision) {
      return { saved, error: "pairConflict" };
    }

    // The same private CAS that handles worship sync guards concurrent submissions,
    // source changes, manual edits, closed weeks and publication races.
    let version = snapshot.draft?.version ?? 0;
    let revision = snapshot.history?.revision ?? 0;
    const attempt: SermonSubmission["attempts"][number] = { at: now, state: "running" };
    const submission: SermonSubmission = { ...last, attempts: [...attempts, attempt] };
    const sourceSnapshot = snapshot.source;
    const actor = user.id;
    async function commit(content: BulletinContent, entries: BulletinSyncHistory) {
      if (!validBulletinContent(content)) throw new Error("invalid_output");
      const result = await db.rpc("commit_bulletin_worship_sync", {
        p_day: day, p_version: version, p_revision: revision, p_source: sourceSnapshot,
        p_content: content, p_actor: actor, p_entries: { ...entries,
          sermonPair: { rowId, base: null, submission } },
      });
      if (result.error || !result.data) throw new Error(result.error?.code === "40001" ? "source_changed" : "sync_write");
      version = result.data.version;
      revision = result.data.revision;
      if (result.data.changed) revalidatePath("/bulletin");
    }
    // Leave an existing draft untouched until both translations pass validation.
    const baseline = draft ?? structuredClone(plan.content);
    const entries = draft ? prior : plan.entries;
    await commit(baseline, entries);
    const usage: unknown[] = [];
    const generate = async (kind: "sermon" | "sharing") => {
      const payload = bulletinGenerationInput(kind, sermon, day, []);
      const result = await generateBulletinPart(kind, payload);
      usage.push({ kind, ...result.usage });
      return parseBulletinGeneration(kind, result.raw, [], data);
    };
    const [translation, sharing] = await Promise.allSettled([generate("sermon"), generate("sharing")]);
    attempt.usage = usage;
    await editor(true);
    try {
      if (translation.status === "rejected") throw translation.reason;
      if (sharing.status === "rejected") throw sharing.reason;
      submission.output = plan.apply(sermon, translation.value, sharing.value);
    } catch (error) {
      attempt.state = "failed";
      await commit(baseline, entries);
      const code = generationErrorCode(error);
      return { saved, error: ["timeout", "quota", "rate_limit", "invalid_answer", "invalid_sharing"].includes(code)
        ? generationErrorMessages[code] : "pairFailed" };
    }
    submission.completed = fingerprint;
    attempt.state = "done";
    await commit(plan.content, plan.entries);
    return { saved };
  } catch (error) {
    const code = generationErrorCode(error);
    return { saved, error: code === "source_changed" ? "pairConflict" :
      code === "forbidden" ? "pairForbidden" : "pairUnknown" };
  }
}
