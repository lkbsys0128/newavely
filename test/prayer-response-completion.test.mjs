import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";
import { configuredEnv, input, jobRow, requestId, verifiedResult } from "./helpers/prayer-generation-fixture.mjs";

const env = { ...configuredEnv, PRAYER_GENERATION_PROVIDER: "responses", OPENAI_API_KEY: "fixture",
  NEXT_PUBLIC_SUPABASE_URL: "https://db.example.test", NEXT_PUBLIC_SUPABASE_ANON_KEY: "fixture" };

function setup({ status = "running", denied = false, claim = "claimed", matches = [true,true,true,true], revokeDuringVision = false,
  researchStatus = "completed", wrongDate = false, reserve = true, continuationFails = false, researchLimit = false,
  commitFailures = 0 } = {}) {
  let rowStatus = status;
  let saved = 0;
  let vision = 0;
  let polls = 0;
  let claimed = false;
  let revoked = denied;
  let continuations = 0;
  let commits = 0;
  const now = new Date().toISOString();
  const candidate = verifiedResult(now);
  candidate.songs.forEach((song) => { song.scoreImageVerified = false; });
  if (wrongDate) candidate.devotional.date = "2000-01-01";
  const client = { rpc: async (name, params) => {
    if (revoked) return { error: { code: "P0001" } };
    if (name === "get_prayer_generation_task") return { data: { input, status: rowStatus, created_at: now, api_trigger_id: "responses_v1" } };
    if (name === "get_prayer_resource_research") return { error: { code: "PGRST202" } };
    if (name === "claim_prayer_response_result") {
      if (claimed || claim !== "claimed") return { data: { state: claimed ? "busy" : claim } };
      claimed = true;
      return { data: { state: "claimed", run_id: "resp_fixture" } };
    }
    if (name === "reserve_prayer_research_step") return researchLimit ? { error: { code: "P0002" } } : { data: reserve };
    if (name === "commit_prayer_research_step") {
      commits += 1;
      if (commits <= commitFailures) return { error: { code: "08006" } };
      assert.equal(params.p_previous_response_id, "resp_fixture");
      assert.equal(params.p_response_id, "resp_next");
      return { data: true };
    }
    if (name === "report_prayer_generation_status") rowStatus = params.p_status;
    else if (name === "save_prayer_generation_draft") rowStatus = "needs_input";
    else if (name === "complete_prayer_generation_request") {
      saved += 1;
      assert.equal(params.p_entries.length, 8);
      assert.equal(JSON.stringify(params.p_entries).includes("duranno.com"), false);
      assert.ok(params.p_result.songs.every((song) => song.scoreImageVerified));
      rowStatus = "completed";
    } else throw new Error(`unexpected RPC ${name}`);
    return { data: jobRow({ status: rowStatus, ...(rowStatus === "completed" ? { meeting_id: "50000000-0000-4000-8000-000000000001" } : {}) }) };
  } };
  const load = createPrayerModuleLoader({ env, mocks: {
    "@supabase/supabase-js": { createClient: () => client },
    "next/cache": { revalidatePath() { throw new Error("worker cannot depend on request cache context"); } },
    "./prayer-responses-client": {
      getPrayerResponse: async () => { polls += 1; return { status: researchStatus, result: candidate, ...(researchStatus === "needs_input" ? { candidate } : {}) }; },
      continuePrayerResponse: async () => {
        continuations += 1;
        if (continuationFails) throw new Error("uncertain");
        return "resp_next";
      },
      verifyPrayerScoreImages: async () => { vision += 1; revoked = revokeDuringVision; return matches.every(Boolean); },
    },
  } });
  return { run: load("src/lib/prayer-response-completion.ts").completePrayerResponse,
    state: () => ({ status: rowStatus, saved, vision, polls }), tools: () => ({ continuations, commits }) };
}

test("research source continuation reserves once and commits next response without saving", async () => {
  const app = setup({ researchStatus: "tools_required" });
  await Promise.all([app.run(requestId, input), app.run(requestId, input)]);
  assert.deepEqual(app.tools(), { continuations: 1, commits: 1 });
  assert.equal(app.state().saved, 0);
  assert.equal(app.state().vision, 0);
});

test("lost DB acknowledgement retries only the same continuation commit", async () => {
  const app = setup({ researchStatus: "tools_required", commitFailures: 2 });
  await app.run(requestId, input);
  assert.deepEqual(app.tools(), { continuations: 1, commits: 3 });
  assert.equal(app.state().saved, 0);
});

test("lost research reservations and limits never dispatch; uncertain paid continuation never retries", async () => {
  for (const options of [{ reserve: false }, { researchLimit: true }]) {
    const app = setup({ researchStatus: "tools_required", ...options });
    await app.run(requestId, input);
    assert.equal(app.tools().continuations, 0);
    assert.equal(app.state().saved, 0);
    if (options.researchLimit) assert.equal(app.state().status, "needs_input");
  }
  const app = setup({ researchStatus: "tools_required", continuationFails: true });
  await app.run(requestId, input);
  await app.run(requestId, input);
  assert.deepEqual(app.tools(), { continuations: 1, commits: 0 });
  assert.equal(app.state().status, "failed");
});

test("server research -> actual image verification -> audited save path completes without MCP or browser session", async () => {
  const app = setup();
  assert.equal(await app.run(requestId, input), true);
  assert.deepEqual(app.state(), { status: "completed", saved: 1, vision: 1, polls: 1 });
  assert.equal(await app.run(requestId, input), true);
  assert.equal(app.state().saved, 1, "completed replay does not write or verify twice");
});

test("cancelled, completed, expired/revoked and claim losers cannot incur provider or image costs", async () => {
  for (const options of [{ status: "cancelled" }, { status: "completed" }, { denied: true }, { claim: "busy" }, { claim: "done" }]) {
    const app = setup(options);
    await app.run(requestId, input);
    assert.equal(app.state().polls, 0);
    assert.equal(app.state().vision, 0);
    assert.equal(app.state().saved, 0);
  }
});

test("provider completion alone, wrong date and mismatched images never become saved success", async () => {
  for (const options of [{ researchStatus: "needs_input" }, { wrongDate: true }, { matches: [true,false,true,true] }]) {
    const app = setup(options);
    try { await app.run(requestId, input); } catch { /* Image failure is persisted; next tick observes terminal state. */ }
    assert.equal(app.state().status, "needs_input");
    assert.equal(app.state().saved, 0);
  }
});

test("registration revoked while vision is running prevents the final DB save", async () => {
  const app = setup({ revokeDuringVision: true });
  await assert.rejects(app.run(requestId, input));
  assert.equal(app.state().saved, 0);
  assert.equal(await app.run(requestId, input), true);
});

test("parallel UI/worker polls use a single result claim and one image verification", async () => {
  const app = setup();
  await Promise.all([app.run(requestId, input), app.run(requestId, input)]);
  assert.equal(app.state().polls, 1);
  assert.equal(app.state().vision, 1);
  assert.equal(app.state().saved, 1);
});

test("worker deadline is terminal without another paid research call", async () => {
  const app = setup();
  assert.equal(await app.run(requestId, input, true), true);
  assert.deepEqual(app.state(), { status: "failed", saved: 0, vision: 0, polls: 0 });
});

test("workflow enqueue is idempotent and contains no tokens or model result", async () => {
  let calls = 0;
  const load = createPrayerModuleLoader({ mocks: {
    "workflow/api": { start: async (_fn, args, options) => {
      calls += 1;
      assert.equal(JSON.stringify(args), JSON.stringify([requestId, input]));
      assert.equal(options.experimental_hook.token, `prayer-completion:${requestId}`);
      assert.equal(options.experimental_hook.experimental_minRetention, "1 day");
      if (calls === 2) throw { duplicate: true };
      if (calls === 3) throw new Error("credential-containing transport error");
    } },
    "workflow/errors": { HookConflictError: { is: (error) => error.duplicate === true } },
    "@/workflows/prayer-generation": { finishPrayerGeneration() {} },
  } });
  const { schedulePrayerCompletion } = load("src/lib/prayer-workflow-server.ts");
  await schedulePrayerCompletion(requestId, input);
  await schedulePrayerCompletion(requestId, input);
  await assert.rejects(schedulePrayerCompletion(requestId, input), /prayer-worker-start-unconfirmed/);
});

test("durable worker resumes after pending results and transient failures", async () => {
  let checks = 0;
  let sleeps = 0;
  const load = createPrayerModuleLoader({ mocks: {
    "workflow": { sleep: async (duration) => { assert.equal(duration, "20s"); sleeps += 1; } },
    "@/lib/prayer-response-completion": { completePrayerResponse: async () => {
      checks += 1;
      if (checks === 1) throw new Error("transport");
      return checks === 3;
    } },
  } });
  await load("src/workflows/prayer-generation.ts").finishPrayerGeneration(requestId, input);
  assert.equal(checks, 3);
  assert.equal(sleeps, 2);
  const route = readFileSync(new URL("../src/app/api/prayer-agent/mcp/route.ts", import.meta.url), "utf8");
  assert.match(route, /config.provider === "responses".*status: 404/);
});

function setupResourceWorker({ searchCalls = 5, failRetry = false, loseCommit = false, resumeOnly = false } = {}) {
  const songInput = { eventDate: "2026-12-23", beforeSongs: ["Known Song / Known Band"], afterSongs: [] };
  const now = new Date().toISOString();
  const [track, source, image, devotionalUrl] = [
    "https://music.bugs.co.kr/track/212", "https://example.com/score", "https://example.com/score.png",
    "https://www.duranno.com/qt/view/bible.asp?qtDate=2026-12-23",
  ];
  const identity = { title: "Known Song", artist: "Known Band", album: "", version: "", composer: "", lyricist: "" };
  const proposal = { songs: [{ index: 0, identity, ambiguous: false, lyricsUrls: [track],
    scores: resumeOnly ? [{ sourceUrl: source, imageUrls: [image] }] : [] }],
    devotional: { date: songInput.eventDate, title: "Today's reading", book: 30, chapter: 6, passage: "아모스 6:8-14", sourceUrl: devotionalUrl } };
  const next = { songs: [{ ...proposal.songs[0], lyricsUrls: [], scores: [{ sourceUrl: source, imageUrls: [image] }] }], devotional: null };
  let order = [];
  let status = "running";
  let runId = "resp_initial";
  let review = resumeOnly ? { response: "resp_initial" } : null;
  let reserved = null;
  let savedDraft = null;
  let savedResult = null;
  let postCount = 0;
  let visionCount = 0;
  let commits = 0;
  const client = { rpc: async (name, params) => {
    order.push(name);
    if (name === "get_prayer_generation_task") return { data: { input: songInput, status, api_trigger_id: "responses_v1", created_at: now } };
    if (name === "claim_prayer_response_result") return { data: { state: "claimed", run_id: runId } };
    if (name === "get_prayer_resource_research") return { data: { history: [], usage: { searches: searchCalls, outputTokens: 600, researchResponses: 1 },
      checkpoint: reserved, reviewCheckpoint: review?.response === runId ? review.checkpoint : null } };
    if (name === "report_prayer_generation_status") return { data: jobRow({ input: songInput, status }) };
    if (name === "checkpoint_prayer_resource_review") {
      if (params.p_checkpoint) {
        review = { response: runId, checkpoint: params.p_checkpoint };
        return { data: { claimed: false, checkpoint: review.checkpoint } };
      }
      if (review?.response === runId) return { data: { claimed: false, checkpoint: review.checkpoint ?? null } };
      review = { response: runId };
      return { data: { claimed: true, checkpoint: null } };
    }
    if (name === "reserve_prayer_resource_retry") {
      if (reserved) return { data: false };
      reserved = params.p_checkpoint;
      return { data: true };
    }
    if (name === "commit_prayer_research_step") {
      if (++commits === 1 && loseCommit) return { error: { code: "08006" } };
      runId = params.p_response_id;
      return { data: true };
    }
    if (name === "save_prayer_generation_draft") {
      status = "needs_input"; savedDraft = params.p_draft;
      return { data: { status } };
    }
    if (name === "complete_prayer_generation_request") {
      savedResult = params.p_result; status = "completed";
      return { data: { status } };
    }
    throw new Error(name);
  } };
  const load = createPrayerModuleLoader({ env, fetch: async (url) => {
    const html = url === track
      ? '<meta property="sc:track_title" content="Known Song"><meta property="sc:artist_nm" content="Known Band"><div class="lyricsContainer"><xmp>fixture lyrics</xmp></div>'
      : '<div class="date">2026.12.23</div><h1><em>Today\'s reading</em><span>아모스 6:8-14</span></h1>';
    return new Response(html, { headers: { "content-type": "text/html" } });
  }, mocks: {
    "@supabase/supabase-js": { createClient: () => client }, "next/cache": { revalidatePath() {} },
    "./prayer-responses-client": {
      getPrayerResponse: async () => ({ status: "resource_research", proposal: runId === "resp_initial" ? proposal : next,
        observedUrls: [track, source, image, devotionalUrl], failed: false }),
      triggerPrayerResponse: async (_config, data) => {
        postCount += 1;
        assert.equal(data.resources, "retry");
        const retry = JSON.parse(data.input);
        assert.equal(retry.devotional, false);
        assert.deepEqual(retry.songs[0].resources, ["score"]);
        if (failRetry) throw new Error("unknown provider acknowledgement");
        return { runId: "resp_retry" };
      },
      verifyPrayerScoreBatches: async () => { visionCount += 1; return [true]; },
    },
  } });
  const run = load("src/lib/prayer-response-completion.ts").completePrayerResponse;
  return { tick: () => run(requestId, songInput), state: () => ({ order, savedDraft, savedResult, postCount, visionCount, commits }) };
}

test("durable sparse retry resumes verified siblings, handles a lost commit, and saves only once", async () => {
  const app = setupResourceWorker({ loseCommit: true });
  assert.equal(await app.tick(), false);
  assert.equal(app.state().postCount, 1);
  assert.equal(app.state().commits, 2);
  assert.equal(await app.tick(), true);
  assert.equal(await app.tick(), true);
  const state = app.state();
  assert.equal(state.savedResult.songs[0].lyricsUrl, "https://music.bugs.co.kr/track/212");
  assert.equal(state.visionCount, 1);
  assert.equal(state.savedDraft, null);
  assert.equal(state.order.filter((name) => name === "complete_prayer_generation_request").length, 1);
});

test("budget exhaustion and uncertain retry preserve the private draft without redispatch", async () => {
  for (const options of [{searchCalls: 18}, {failRetry: true}]) {
    const app = setupResourceWorker(options);
    await app.tick();
    await app.tick();
    const state = app.state();
    assert.equal(state.postCount, options.failRetry ? 1 : 0);
    assert.equal(state.visionCount, 0);
    assert.equal(state.savedDraft.entries[1].sourceUrl, "https://music.bugs.co.kr/track/212");
    assert.equal(state.savedResult, null);
  }
});

test("resuming an interrupted image inspection retains source data without a second paid vision call", async () => {
  const app = setupResourceWorker({ searchCalls: 18, resumeOnly: true });
  assert.equal(await app.tick(), true);
  assert.equal(app.state().visionCount, 0);
  assert.equal(app.state().postCount, 0);
  assert.equal(app.state().savedDraft.entries[1].sourceUrl, "https://music.bugs.co.kr/track/212");
  assert.deepEqual(JSON.parse(JSON.stringify(app.state().savedDraft.entries[1].additionalSourceUrls)), ["https://example.com/score"]);
});
