import { createClient } from "@supabase/supabase-js";
import { getSupabaseEnv } from "./supabase/env";
import { createPrayerRequestToken, getPrayerAgentConfig } from "./prayer-agent-server";
import { createPrayerGenerationHandlers } from "./prayer-generation-callback";
import { prepareGeneratedPrayer, prayerGenerationRequestInputSchema, type PrayerGenerationInput } from "./prayer-generation";
import { continuePrayerResponse, getPrayerResponse, triggerPrayerResponse, verifyPrayerScoreBatches, verifyPrayerScoreImages } from "./prayer-responses-client";
import { preparePartialPrayer } from "./prayer-partial-result";
import { createPrayerUsageObserver } from "./prayer-usage";
import { prayerProgressMessages } from "./ai-generation-progress";
import { assemblePrayerResearch, missingPrayerResources, prayerResearchContextSchema, prayerResourceSearchInput,
  prayerResourceReviewSchema, researchBudget, reviewPrayerResources, type PrayerResearchCheckpoint } from "./prayer-resource-research";

/** Returns true only when no more work is needed. No provider payload or capability is returned. */
export async function completePrayerResponse(requestId: string, input: PrayerGenerationInput, timedOut = false) {
  const started = Date.now();
  const config = getPrayerAgentConfig();
  if (!config || config.provider !== "responses") return true;
  const requestToken = createPrayerRequestToken(config.signingSecret, requestId, input);
  const { supabaseUrl, supabaseAnonKey } = getSupabaseEnv();
  const client = createClient(supabaseUrl, supabaseAnonKey, { auth: { autoRefreshToken: false, persistSession: false } });
  const task = await client.rpc("get_prayer_generation_task", { p_id: requestId, p_token: requestToken });
  // Revoked registration, expiry and cancellation are checked before any paid external work.
  if (task.error?.code === "P0001") return true;
  if (task.error || !task.data) throw new Error("prayer-task-unavailable");
  if (!["queued", "running"].includes(task.data.status) || task.data.api_trigger_id !== config.triggerId) return true;
  // Only the capability-bound DB snapshot is authoritative, including after a workflow resume.
  const reuse = task.data.input?.reuse ? prayerGenerationRequestInputSchema.parse(task.data.input).reuse : undefined;
  const handlers = createPrayerGenerationHandlers(false);
  const report = async (status: "needs_input" | "failed" | "running", message: string) => {
    const result = await handlers.report({ requestId, requestToken, status, message });
    if (result.isError) throw new Error("prayer-status-unavailable");
    return status !== "running" || !["queued", "running"].includes(result.status);
  };
  const usage = createPrayerUsageObserver(client, requestId, requestToken);
  async function requestEnded() {
    const latest = await client.rpc("get_prayer_generation_task", { p_id: requestId, p_token: requestToken });
    return latest.error?.code === "P0001" || Boolean(latest.data && !["queued", "running"].includes(latest.data.status));
  }
  async function saveDraft(draft: unknown) {
    const saved = await client.rpc("save_prayer_generation_draft", { p_id: requestId, p_token: requestToken, p_draft: draft });
    if (saved.error?.code === "P0001" && await requestEnded()) return true;
    if (saved.error || !saved.data) throw new Error("prayer-draft-save-unconfirmed");
    return true;
  }
  async function commitResearch(previousId: string, nextId: string) {
    for (let attempt = 0; attempt < 3; attempt += 1) {
      try {
        const committed = await client.rpc("commit_prayer_research_step", {
          p_id: requestId, p_token: requestToken, p_previous_response_id: previousId, p_response_id: nextId,
        });
        if (!committed.error && committed.data === true) return false;
        if (committed.error?.code === "P0001") return true;
        if (!committed.error && committed.data === false) return false;
      } catch { /* Retry this idempotent DB acknowledgement, never the paid POST. */ }
    }
    throw new Error("prayer-research-commit-unconfirmed");
  }
  if (timedOut) {
    const context = await client.rpc("get_prayer_resource_research", { p_id: requestId, p_token: requestToken });
    const saved = prayerResearchContextSchema.safeParse(context.data);
    const partial = saved.success ? saved.data.reviewCheckpoint ?? saved.data.checkpoint : null;
    if (partial) return saveDraft(assemblePrayerResearch(input, partial, reuse).draft);
    return report("failed", "생성 제한 시간을 초과했습니다. 자료를 확인한 뒤 다시 요청해주세요.");
  }
  const claim = await client.rpc("claim_prayer_response_result", { p_id: requestId, p_token: requestToken });
  if (claim.error) throw new Error("prayer-result-claim-unavailable");
  if (claim.data?.state === "done") return true;
  if (claim.data?.state !== "claimed") return false;
  const response = await getPrayerResponse(config, claim.data.run_id, requestId, fetch, usage);
  if (response.status === "resource_research") {
    const context = await client.rpc("get_prayer_resource_research", { p_id: requestId, p_token: requestToken });
    if (context.error?.code === "P0001") return true;
    if (context.error) throw new Error("prayer-resource-context-unavailable");
    const { history, archive, usage: totals, checkpoint } = prayerResearchContextSchema.parse(context.data);
    if (await report("running", prayerProgressMessages.validation)) return true;
    const reviewParams = { p_id: requestId, p_token: requestToken, p_response_id: claim.data.run_id };
    const begun = await client.rpc("checkpoint_prayer_resource_review", { ...reviewParams, p_checkpoint: null });
    if (begun.error?.code === "P0001") return true;
    if (begun.error) throw new Error("prayer-resource-review-claim-unavailable");
    const review = prayerResourceReviewSchema.parse(begun.data);
    if (review.pending) return false;
    let state = review.checkpoint ?? (response.proposal
      ? await reviewPrayerResources(input, response.proposal, {
        previous: checkpoint ?? undefined, observedUrls: response.observedUrls, history, archive, reuse,
        verifyScores: (songs) => review.claimed ? verifyPrayerScoreBatches(config, { songs }, fetch, usage) : Promise.resolve([]),
        onObservation: (details) => console.info("prayer-generation: resource review", { requestId, ...details }),
      })
      : checkpoint ?? await reviewPrayerResources(input, { songs: [], devotional: null }, {
        observedUrls: [], history: [], reuse, verifyScores: async () => [],
      }));
    if (!review.checkpoint) {
      const reviewed = await client.rpc("checkpoint_prayer_resource_review", { ...reviewParams, p_checkpoint: state });
      if (reviewed.error?.code === "P0001") return true;
      if (reviewed.error) throw new Error("prayer-resource-review-unconfirmed");
      state = prayerResourceReviewSchema.parse(reviewed.data).checkpoint ?? state;
    }
    const { draft, result } = assemblePrayerResearch(input, state, reuse);
    if (result) {
      const manualDraft = { ...draft, issues: [{ entryIndex: input.beforeSongs.length + 2, message: "research:save" }] };
      let prepared;
      try { prepared = prepareGeneratedPrayer(input, result, { createdAt: task.data.created_at, requestToken, reuse }); }
      catch { return saveDraft(manualDraft); }
      if (await report("running", prayerProgressMessages.save)) return true;
      const saved = await client.rpc("complete_prayer_generation_request", {
        p_id: requestId, p_token: requestToken, p_entries: prepared.entries, p_result: prepared.result,
      });
      if (saved.error?.code === "P0001") return await requestEnded() || saveDraft(manualDraft);
      if (saved.error || !saved.data) throw new Error("prayer-resource-save-unconfirmed");
      return true;
    }
    const pendingResources = missingPrayerResources(state, reuse);
    const mayRetry = !checkpoint && !response.failed && (pendingResources.length > 0 || !state.devotional)
      && totals.researchResponses >= 1 && totals.researchResponses < researchBudget.responses
      && totals.searches + 6 <= researchBudget.searches && totals.outputTokens + 2600 <= researchBudget.outputTokens;
    if (!mayRetry) {
      let finalState: PrayerResearchCheckpoint = state;
      if (!checkpoint && !response.failed && pendingResources.length) {
        finalState = { ...state, songs: state.songs.map((song) => ({ ...song,
          lyricsFailure: song.lyricsFailure === "no_search_results" ? "budget_exhausted" : song.lyricsFailure,
          scoreFailure: song.scoreFailure === "no_search_results" ? "budget_exhausted" : song.scoreFailure,
        })) };
      }
      return saveDraft(finalState === state ? draft : assemblePrayerResearch(input, finalState, reuse).draft);
    }
    // The completed review is durable. Leave the paid POST for the next tick when
    // this invocation cannot leave room for a 20-second dispatch and database commit.
    if (Date.now() - started > 28000) return false;
    const previousId = claim.data.run_id;
    const reserved = await client.rpc("reserve_prayer_resource_retry", {
      p_id: requestId, p_token: requestToken, p_previous_response_id: previousId, p_checkpoint: state,
    });
    if (reserved.error?.code === "P0001") return true;
    if (reserved.error?.code === "P0002") return saveDraft(draft);
    if (reserved.error) throw new Error("prayer-resource-reservation-unavailable");
    if (reserved.data !== true) return false;
    let nextId: string;
    try {
      const run = await triggerPrayerResponse(config, { requestId, resources: "retry", input: prayerResourceSearchInput(input, history, state, undefined, reuse) });
      nextId = run.runId;
    } catch { return saveDraft(draft); }
    return commitResearch(previousId, nextId);
  }
  if (reuse && ["tools_required", "completed", "needs_input"].includes(response.status)) {
    return report("needs_input", "보관함 곡을 유지할 수 없는 응답입니다. 직접 보완해주세요.");
  }
  if (response.status === "tools_required") {
    const previousId = claim.data.run_id;
    const reserved = await client.rpc("reserve_prayer_research_step", {
      p_id: requestId, p_token: requestToken, p_previous_response_id: previousId,
    });
    if (reserved.error?.code === "P0002") return report("needs_input", "자료 확인 횟수 한도에 도달했습니다. 확인되지 않은 자료를 저장하지 않았습니다. [research_limit]");
    if (reserved.error) throw new Error("prayer-research-reservation-unavailable");
    if (!reserved.data) return false;
    let nextId: string;
    try { nextId = await continuePrayerResponse(config, previousId, requestId, response.calls); }
    catch {
      return report("failed", "자료 확인 후 AI 연결을 이어가지 못했습니다. 중복 실행 방지를 위해 자동 재요청하지 않았습니다. [research_continuation]");
    }
    return commitResearch(previousId, nextId);
  }
  if (response.status === "failed") {
    const messages = {
      output_limit: "AI 응답이 출력 한도에 도달해 중단됐습니다. 기도회는 저장되지 않았습니다. 관리자에게 알려주세요.",
      content_filter: "AI 응답이 안전 정책에 따라 중단됐습니다. 기도회는 저장되지 않았습니다.",
      cancelled: "AI 생성 작업이 취소됐습니다. 기도회는 저장되지 않았습니다.",
      provider_error: "AI 서비스에서 생성 작업을 완료하지 못했습니다. 기도회는 저장되지 않았습니다. 관리자에게 알려주세요.",
    };
    return report("failed", messages[response.reason ?? "provider_error"]);
  }
  if (response.status === "needs_input" && response.candidate) {
    if (await report("running", prayerProgressMessages.validation)) return true;
    const draft = await preparePartialPrayer(input, response.candidate,
      (song) => verifyPrayerScoreImages(config, { songs: [song] }, fetch, createPrayerUsageObserver(client, requestId, requestToken)),
      { createdAt: task.data.created_at, requestToken, issues: response.issues });
    const saved = await client.rpc("save_prayer_generation_draft", { p_id: requestId, p_token: requestToken, p_draft: draft });
    if (saved.error || !saved.data) throw new Error("prayer-draft-save-unconfirmed");
    return true;
  }
  if (response.status === "needs_input") return report("needs_input", response.message ?? "찬양 또는 말씀 자료를 확인하지 못했습니다. 관리자에게 알려주세요.");
  if (response.status === "queued") return false;
  if (response.status !== "completed") return report("running", "찬양과 말씀 자료를 확인하고 있습니다.");
  try {
    prepareGeneratedPrayer(input, { ...response.result,
      songs: response.result.songs.map((song) => ({ ...song, scoreImageVerified: true })) },
    { createdAt: task.data.created_at, requestToken });
  } catch {
    return report("needs_input", "자료의 날짜, 찬양 순서 또는 링크가 요청과 일치하지 않습니다. 입력을 확인해주세요.");
  }
  // Shared server validation loads actual score images and uses the existing audited save RPC.
  const result = await handlers.submit({ requestId, requestToken, result: response.result });
  if (result.isError) throw new Error("prayer-save-not-confirmed");
  return true;
}
