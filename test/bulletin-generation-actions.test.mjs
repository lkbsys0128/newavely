import assert from "node:assert/strict";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";
import { loadTsModule } from "./load-ts-module.mjs";

const input = { id: "11111111-1111-4111-8111-111111111111", date: "2026-12-06", kind: "announcements", announcementDigest: "a".repeat(64) };
const approved = { approved: true, digest: input.announcementDigest, parsed: { sections: [{ rows: [
  { id: "announcement-1", title: "Event", body: "Details", url: "https://example.com" },
] }] } };
const candidate = { kind: "announcements", rows: [], events: [], warnings: [] };
function setup({ role = "admin", status = "active", claim, failure, parseFailure, rpc, provider, snapshot = () => approved } = {}) {
  const calls = []; let providerCalls = 0;
  const supabase = {
    from(table) {
      assert.equal(table, "members", "announcements must not depend on a sermon");
      return { select() { return this; }, eq() { return this; }, maybeSingle: async () => ({ data: { role, status } }) };
    },
    async rpc(name, params) { calls.push({ name, params }); if(rpc) return rpc(name,params); return name === "claim_bulletin_generation" ? claim ?? { data: { claimed: true } } : { data: true }; },
  };
  const loader = createPrayerModuleLoader({ env: { BULLETIN_AI_ENABLED: "true", BULLETIN_AI_MODEL: "test", OPENAI_API_KEY: "not-a-real-key" }, mocks: {
    "server-only": {},
    "@/lib/supabase/individual-access": { readIndividualAccess: async () => ["sermons","bulletin","sheetSync"] },
    "next/cache": { revalidatePath() {} },
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase, user: { id: "editor" } }) },
    "@/lib/bulletin-content": { newBulletinRow: title => ({ title }) },
    "@/lib/supabase/announcement-snapshot": { readManagedAnnouncementSnapshot: async date => {
      assert.equal(date, input.date); return snapshot();
    } },
    "@/lib/bulletin-generation": { ...loadTsModule("../src/lib/bulletin-generation.ts"), parseBulletinGeneration: () => { if (parseFailure) throw new Error(parseFailure); return structuredClone(candidate); } },
    "@/lib/bulletin-generation-server": { generateBulletinPart: async () => { providerCalls++; if (provider) return provider(); if (failure) throw typeof failure === "string" ? new Error(failure) : failure; return { raw: {}, usage: { total_tokens: 42 } }; } },
  } });
  return { actions: loader("src/app/sermons/actions.ts"), load: loader, calls, providerCalls: () => providerCalls };
}
test("announcement candidates use the reviewed source without requiring a sermon or publishing", async () => {
  const app = setup(); const result = await app.actions.prepareBulletinPart(input);
  assert.equal(result.candidate.context.date, input.date);
  assert.equal(app.providerCalls(), 1);
  assert.deepEqual(app.calls.map(call => call.name), ["claim_bulletin_generation", "finish_bulletin_generation"]);
  assert.equal(app.calls[0].params.p_snapshot.announcements[0].body, "Details");
});
test("all non-admin or unregistered roles are blocked before provider calls", async () => {
  for (const role of ["leader", "staff", "assistant", "welcome", "member"]) {
    const app = setup({ role }); assert.equal((await app.actions.prepareBulletinPart(input)).error, "bulletinAiForbidden"); assert.equal(app.providerCalls(), 0);
  }
  const app = setup({ status: "new" }); assert.equal((await app.actions.prepareBulletinPart(input)).error, "bulletinAiForbidden");
});
test("only the approved server revision can reach the provider", async () => {
  for (const changes of [{ announcements: [{ title: "Unreviewed" }] }, { announcementDigest: undefined },
    { date: "2026-12-07" }, { announcementDigest: "b".repeat(64) }]) {
    const app = setup();
    assert.ok((await app.actions.prepareBulletinPart({ ...input, ...changes })).error);
    assert.equal(app.providerCalls(), 0);
    assert.equal(app.calls.length, 0);
  }
  for (const value of [null, { approved: false }, { ...approved, parsed: { sections: [] } }]) {
    const app = setup({ snapshot: () => value });
    assert.ok((await app.actions.prepareBulletinPart(input)).error);
    assert.equal(app.providerCalls(), 0);
  }
});
test("a changed approval during writing discards the candidate and preserves usage", async () => {
  let current = approved;
  const app = setup({ snapshot: () => current, provider: () => {
    current = { approved: false };
    return { raw: {}, usage: { total_tokens: 12 } };
  } });
  const result = await app.actions.prepareBulletinPart(input);
  assert.equal(result.error, "bulletinAdsChanged");
  assert.equal(result.candidate, undefined);
  assert.equal(app.calls.at(-1).params.p_state, "failed");
  assert.equal(app.calls.at(-1).params.p_usage.total_tokens, 12);
});
test("completed retries recover the candidate without a second API charge", async () => {
  const app = setup({ claim: { data: { claimed: false, state: "completed", result: candidate } } });
  assert.equal((await app.actions.prepareBulletinPart(input)).candidate.kind, "announcements"); assert.equal(app.providerCalls(), 0);
});

test("bulletin progress emits real milestones and resolves only after the candidate is saved", async () => {
  let releaseProvider, releaseSave, markSaveStarted;
  const saveStarted = new Promise(resolve => { markSaveStarted = resolve; });
  const app = setup({
    provider: () => new Promise(resolve => { releaseProvider = resolve; }),
    rpc: async (name) => name === "claim_bulletin_generation" ? { data: { claimed: true } } : new Promise(resolve => {
      markSaveStarted(); releaseSave = resolve;
    }),
  });
  const { POST } = app.load("src/app/api/bulletin-generation/prepare/route.ts");
  const url = "https://example.test/api/bulletin-generation/prepare";
  const request = (origin) => new Request(url, { method: "POST", body: JSON.stringify(input), headers: { origin, "content-type": "application/json" } });
  assert.equal((await POST(request("https://other.test"))).status, 403);
  assert.equal(app.providerCalls(), 0);
  let markProviderVisible;
  const providerVisible = new Promise(resolve => { markProviderVisible = resolve; });
  const stages = [];
  const client = createPrayerModuleLoader({ fetch: async () => {
    const response = await POST(request("https://example.test"));
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
    return response;
  } })("src/lib/bulletin-progress-client.ts");
  let complete = false;
  const result = client.prepareBulletinWithProgress(input, stage => {
    stages.push(stage);
    if (stage === "provider") markProviderVisible();
  }).then(value => { complete = true; return value; });
  await providerVisible;
  assert.deepEqual(stages, ["input", "provider"]);
  releaseProvider({ raw: {}, usage: { total_tokens: 42 } });
  await saveStarted;
  assert.equal(complete, false);
  releaseSave({ data: true });
  assert.equal((await result).candidate.context.date, input.date);
  assert.deepEqual(stages, ["input", "provider", "validation", "save"]);
});

test("a dropped progress stream does not confirm a result or restart the request", async () => {
  let requests = 0;
  const { prepareBulletinWithProgress } = createPrayerModuleLoader({ fetch: async () => {
    requests++;
    return new Response('{"stage":"provider"}\n{"stage":"input"}\n');
  } })("src/lib/bulletin-progress-client.ts");
  const stages = [];
  await assert.rejects(prepareBulletinWithProgress(input, stage => stages.push(stage)), /unconfirmed/);
  assert.deepEqual(stages, ["provider"]);
  assert.equal(requests, 1);
});
test("validation failure retains usage and returns only safe diagnostics", async () => {
  const app = setup({ parseFailure: "incomplete_sources" });
  const result = await app.actions.prepareBulletinPart(input);
  assert.equal(result.error, "bulletinAiInvalid"); assert.equal(result.requestId, input.id);
  assert.equal(app.calls.at(-1).params.p_usage.total_tokens, 42);
  assert.equal(app.calls.at(-1).params.p_state, "failed");
});
test("quota errors offer a distinct action and never retry automatically", async () => {
  const app = setup({ failure: "quota" }); assert.equal((await app.actions.prepareBulletinPart(input)).error, "bulletinAiQuota"); assert.equal(app.providerCalls(), 1);
});

test("unclaimed, already-running and rejected claims never start or finish someone else's work", async()=>{
  for(const claim of [{data:{claimed:false,state:"running"}},{data:{claimed:false,state:"cancelled"}},
    {error:{message:"rate_limit"}},{error:{message:"synthetic unavailable"}}]) {
    const app=setup({claim}); const result=await app.actions.prepareBulletinPart(input);
    assert.ok(result.error); assert.equal(app.providerCalls(),0);
    assert.deepEqual(app.calls.map(call=>call.name),["claim_bulletin_generation"]);
  }
});

test("timeout after a successful claim marks failure once and does not retry the provider", async()=>{
  const app=setup({failure:{name:"TimeoutError",message:"private source must not leak"}});
  const result=await app.actions.prepareBulletinPart(input);
  assert.equal(result.error,"bulletinAiTimeout"); assert.equal(app.providerCalls(),1);
  assert.equal(app.calls.at(-1).params.p_state,"failed");
  assert.ok(!JSON.stringify(result).includes("private source"));
});

test("lost completion acknowledgement recovers persisted candidate without a second provider call", async()=>{
  let saved;
  const app=setup({rpc:async(name,params)=>{
    if(name==="claim_bulletin_generation") return {data:saved?{claimed:false,state:"completed",result:saved}:{claimed:true}};
    if(params.p_state==="completed") { saved=params.p_result; return {error:{message:"synthetic lost acknowledgement"}}; }
    return {data:false};
  }});
  assert.equal((await app.actions.prepareBulletinPart(input)).error,"bulletinAiSaveFailed");
  const recovered=await app.actions.prepareBulletinPart(input);
  assert.equal(recovered.candidate.kind,"announcements"); assert.equal(app.providerCalls(),1);
});

test("cancellation during provider work prevents a late candidate from being returned", async()=>{
  let release, start;
  const started=new Promise(resolve=>{start=resolve;});
  let state="running";
  const app=setup({provider:()=>{start();return new Promise(resolve=>{release=resolve;});},rpc:async(name,params)=>{
    if(name==="claim_bulletin_generation") return {data:{claimed:true}};
    if(state!=="running") return {data:false}; state=params.p_state; return {data:true};
  }});
  const pending=app.actions.prepareBulletinPart(input); await started;
  assert.equal((await app.actions.cancelBulletinPart(input.id)).ok,true);
  release({raw:{},usage:{total_tokens:42}});
  const result=await pending; assert.equal(result.candidate,undefined); assert.equal(state,"cancelled");
  assert.equal(app.providerCalls(),1);
  assert.ok(app.calls.every(call=>!call.name.includes("save_web_bulletin")));
});
test("applying AI announcements keeps fresh translations and existing priority", () => {
  const { mergeAnnouncementPriorities } = loadTsModule("../src/lib/bulletin-announcement-priority.ts");
  const old = { id: "a", title: "행사", body: "원문", url: "", announcementPriority: "important", en: { body: { source: "원문", value: "Old" } } };
  const incoming = { ...old, en: { body: { source: "원문", value: "New" } } };
  const result = mergeAnnouncementPriorities([old], [incoming])[0];
  assert.equal(result.en.body.value, "New"); assert.equal(result.announcementPriority, "important");
});
test("resync removes obsolete AI calendar entries while preserving manual entries", () => {
  const { mergeAnnouncementCalendar } = loadTsModule("../src/lib/bulletin-announcements.ts");
  const base = { id: "manual", title: "Manual", body: "", person: "", url: "" };
  const generated = { ...base, id: "generated-old", title: "Removed", schedule: { date: "2026-12-06", time: "14:00", allDay: false, sourceId: "sheet-0-row-1" } };
  assert.deepEqual(Array.from(mergeAnnouncementCalendar([base, generated], [])), [base]);
});
