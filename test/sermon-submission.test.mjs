import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const pair = {
  date: "2026-12-27", preacher: "김예시 목사",
  manuscript: { filename: "12272026.pdf", text: "제목: 주일 제목\n본문: 마 2:1~12\n설교 본문" },
  group: { filename: "20261227.pdf", text: [
    "주일 제목 (마태복음 2:1~12)", "도입: 새해를 맞는 마음",
    "1. 믿음은 ‘작은 순종’에서 시작됩니다. 첫째 해설입니다.",
    "나눔 질문", "1. 언제였나요?", "2. 무엇을 할까요?",
  ].join("\n") },
};
const bilingual = { ko: "순종", en: "Obedience" };
const generated = {
  sermon: { title: "Sunday message", passage: "Matthew 2:1-12", text: "Translation", warnings: [] },
  sharing: { introduction: bilingual, points: [
    { number: 1, before: "Faith begins with", answer: "small steps", after: ".", note: bilingual },
  ], applications: "When? What will you do?", warnings: [] },
};
const json = obj => JSON.parse(JSON.stringify(obj));

function example(outputs = generated) {
  const state = { access: true, draft: null, history: null, calls: [], writes: 0, paths: [] };
  const client = {
    from: table => ({
      select: () => ({ eq: () => ({
        maybeSingle: () => ({ data: { role: "member", status: "active" } }),
        single: () => { assert.equal(table, "sermon_materials"); return { data: state.saved }; },
      }) }),
    }),
    rpc(name, params) {
      assert.equal(name, "save_sermon_material");
      assert.equal(params.p_state, "ready");
      state.writes++;
      state.saved = { id: crypto.randomUUID(), version: 1, state: "ready", data: json(params.p_data), updated_at: "now" };
      return { data: state.saved };
    },
  };
  const db = {
    rpc(name, params) {
      assert.equal(params.p_day, pair.date);
      if (name === "read_bulletin_worship_sync") return { data: state.closed ? null : json({
        source: { sermon: state.saved && { id: state.saved.id, version: 1 } },
        draft: state.draft, history: state.history,
      }) };
      assert.equal(name, "commit_bulletin_worship_sync");
      assert.equal(params.p_actor, "pastor");
      if (params.p_version !== (state.draft?.version ?? 0) || params.p_revision !== (state.history?.revision ?? 0))
        return { error: { code: "40001" } };
      const changed = JSON.stringify(state.draft?.content) !== JSON.stringify(params.p_content);
      state.draft = { version: params.p_version + Number(changed), content: json(params.p_content) };
      state.history = { revision: params.p_revision + 1, entries: json(params.p_entries) };
      return { data: { version: state.draft.version, revision: state.history.revision, changed } };
    },
  };
  const load = appModuleLoader({
    globals: { Buffer, crypto, structuredClone, process: { env: {
      BULLETIN_AI_ENABLED: "true", BULLETIN_AI_MODEL: "test", OPENAI_API_KEY: "test",
    } } },
    mocks: {
      "next/cache": { revalidatePath(path) { state.paths.push(path); } }, "@/app/bulletin/actions": {},
      "@/lib/supabase/individual-access": { readIndividualAccess: () => state.access ? ["sermons"] : [] },
      "@/lib/supabase/request-auth": { getRequestAuth: () => ({ supabase: client, user: { id: "pastor" } }) },
      "@/lib/supabase/service-role": { createServiceRoleClient: () => db },
      "@/lib/role-lab-config": { roleLabBlocksExternalEffects: () => state.lab },
      "@/lib/bulletin-generation-server": { generateBulletinPart: async (kind, payload) => {
        state.calls.push(kind);
        state.onCall?.(kind, payload);
        return { raw: outputs[kind], usage: {} };
      } },
    },
  });
  state.submit = load("src/app/sermons/submit.ts").submitSermonPair;
  state.blank = load("src/lib/bulletin-content.ts").emptyBulletinContent;
  return state;
}

test("the two documents must agree and be for an open Sunday; no side effects without authorization", async () => {
  const s = example();
  s.access = false;
  assert.equal((await s.submit(pair)).error, "pairForbidden");
  s.access = true;
  s.lab = true;
  assert.equal((await s.submit(pair)).error, "sermonAiUnavailable");
  s.lab = false;
  for (const filename of ["20261220.pdf", "12202026.pdf"]) {
    assert.equal((await s.submit({ ...pair, group: { ...pair.group, filename } })).error, "pdfWrongDate");
  }
  assert.equal((await s.submit({ ...pair, date: "2026-12-26" })).error, "pairSunday");
  for (const text of [pair.group.text.replace("제목", "말씀"), pair.group.text.replace("2:1", "3:1")]) {
    assert.equal((await s.submit({ ...pair, group: { ...pair.group, text } })).error, "pairMismatch");
  }
  s.closed = true;
  assert.equal((await s.submit(pair)).error, "pairClosed");
  assert.equal(s.writes, 0);
  assert.equal(s.calls.length, 0);
  assert.ok(!s.paths.includes("/worship"));
});

test("pasted and mixed sources share review, date checks and duplicate protection with PDFs", async () => {
  const s = example();
  const manuscript = { filename: "", text: pair.manuscript.text.replaceAll("\n", "\r\n") };
  const group = { filename: "", text: pair.group.text };
  assert.equal((await s.submit({ ...pair, manuscript, group: { ...group, filename: "12202026.pdf" } })).error, "pdfWrongDate");
  for (const text of ["  ", "a".repeat(60001)]) {
    assert.ok((await s.submit({ ...pair, manuscript: { filename: "", text }, group })).error);
  }
  assert.equal(s.writes, 0);
  for (const sources of [{ manuscript, group }, { manuscript }, { group }, {}]) {
    assert.equal((await s.submit({ ...pair, ...sources })).error, undefined);
  }
  assert.equal(s.writes, 1);
  assert.equal(s.paths.filter(path => path === "/worship").length, 1);
  assert.deepEqual(s.calls, ["sermon", "sharing"]);
  assert.equal(s.saved.data.manuscript, pair.manuscript.text);
});

test("plain guide statements and questions across a page break reach both draft languages without invented blanks", async () => {
  const group = { ...pair.group, text: [
    "주일 제목 (마태복음 2:1~12)", "도입: 함께 읽습니다.",
    "1. 함께 기도합니다. 해설 속 ‘표현’입니다.",
    "2. 함께 배웁니다. 둘째 해설입니다.",
    "3. 함께 섬깁니다. 셋째 해설입니다.",
    "나눔 질문", "", "1. 누구와 함께할까요?", "2. 어떻게 시작할까요?",
  ].join("\n") };
  const points = ["We pray.", "We learn.", "We serve."].map((before, i) =>
    ({ number: i + 1, before, answer: "", after: "", note: bilingual }));
  const s = example({ ...generated, sharing: { ...generated.sharing, points } });
  const result = await s.submit({ ...pair, group });
  assert.equal(result.error, undefined);
  assert.equal(s.saved.data.reflections.length, 3);
  assert.ok(s.saved.data.reflections.every(row => row.answer === ""));
  assert.equal(s.saved.data.reflections[0].note, "해설 속 ‘표현’입니다.");
  assert.equal(s.saved.data.applications, "1. 누구와 함께할까요?\n\n2. 어떻게 시작할까요?");
  const row = s.draft.content.sections[2].rows[1];
  assert.equal(row.body, "1. 함께 기도합니다.\n\n2. 함께 배웁니다.\n\n3. 함께 섬깁니다.");
  assert.equal(row.en.body.value, "1. We pray.\n\n2. We learn.\n\n3. We serve.");
  assert.deepEqual(s.calls, ["sermon", "sharing"]);
});

test("source errors identify the document without starting generation", async () => {
  const s = example();
  const bad = { filename: "", text: "내용" };
  assert.equal((await s.submit({ ...pair, manuscript: bad })).error, "pairManuscriptFormat");
  assert.equal((await s.submit({ ...pair, group: bad })).error, "pairGroupFormat");
  const group = { ...pair.group, text: pair.group.text.split("나눔 질문")[0] };
  assert.equal((await s.submit({ ...pair, group })).error, "pairGroupSections");
  assert.equal(s.writes, 0);
  assert.equal(s.calls.length, 0);
});

test("a delegated pastor can prepare a bilingual draft once without reading it or publishing", async () => {
  const s = example();
  const receipt = await s.submit(pair);
  assert.equal(receipt.error, undefined);
  assert.equal(receipt.saved.title, "주일 제목");
  assert.doesNotMatch(JSON.stringify(receipt), /Translation|설교 본문|sections/);
  const { sections, englishSermon, sermonSource } = s.draft.content;
  assert.equal(sermonSource.id, s.saved.id);
  assert.equal(englishSermon.text, "Translation");
  const message = sections[0].rows.find(row => row.title === "말씀");
  assert.equal(message.person, pair.preacher);
  assert.equal(message.en.body.value, "Sunday message");
  assert.match(sections[0].rows.find(row => row.title.includes("봉독")).url, /VL=40/);
  assert.equal(sections[2].rows.length, 3);
  assert.match(sections[2].rows[1].body, /작은 순종/);
  assert.match(sections[2].rows[1].en.body.value, /small steps/);
  const retry = await s.submit(pair);
  assert.equal(retry.error, undefined);
  assert.deepEqual(retry.saved, receipt.saved, "resume storing PDFs against the same ready revision");
  assert.equal(s.writes, 1);
  assert.deepEqual(s.calls, ["sermon", "sharing"]);
  sections[2].rows[0].body = "직접 수정";
  assert.equal((await s.submit(pair)).error, "pairConflict");
  assert.equal(s.calls.length, 2);
});

test("provider failure keeps existing draft intact, retry preserves unrelated fields and detects a concurrent save", async () => {
  const s = example();
  const draft = s.blank();
  draft.sections[0].rows[0].person = "담당자";
  s.draft = { version: 3, content: json(draft) };
  const original = json(s.draft);
  s.onCall = kind => { if (kind === "sharing") throw new Error("invalid_output"); };
  const result = await s.submit(pair);
  assert.ok(result.error && result.saved);
  assert.deepEqual(s.draft, original);
  s.onCall = undefined;
  assert.equal((await s.submit(pair)).error, undefined);
  assert.equal(s.writes, 1);
  assert.equal(s.draft.content.sections[0].rows[0].person, "담당자");
  s.onCall = () => { s.draft.version++; s.draft.content.englishSermon.text = "Other edit"; };
  const changed = { ...pair, manuscript: { ...pair.manuscript, text: pair.manuscript.text + " 수정" } };
  assert.equal((await s.submit(changed)).error, "pairConflict");
  assert.equal(s.draft.content.englishSermon.text, "Other edit");
});
