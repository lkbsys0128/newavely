import assert from "node:assert/strict";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { createScript, hostFields, scriptIssue } = loadTsModule("../src/lib/worship-mc.ts");
const { applyPolish, polishCandidates, polishSources } = loadTsModule("../src/lib/worship-mc-polish.ts");
const day = "2027-01-03";
const host = {
  ...hostFields(day), title: "감사", passage: "시 100편", greeting: "함께해 주셔서 감사합니다",
  birthdays: "김예시, 테스트", guests: "문가명", instructions: "따뜻하고 간결하게", source: "v1",
};
const rows = [
  { phase: "start", title: "특별 모임", body: "오후 3시 본당에서 만납니다." },
  { phase: "start", title: "기타 안내", body: "참여를 부탁합니다." },
  { phase: "start", title: "문의", body: "담당 김예시" },
  { phase: "start", title: "접수", body: "안내 [영상 재생]" },
  { phase: "start", title: "참여", body: "신청 206-555-0133" },
  { phase: "start", title: "접수 안내", body: "example@example.invalid" },
  { phase: "end", title: "특별 모임", body: "내일 소그룹 모임이 있습니다." },
];
const original = createScript(rows, host);
const ids = polishCandidates(original, host).filter(item => item.title === "특별 모임").map(item => item.id);
const items = polishSources(original, host, rows, ids);
const edits = items.map(({ id, phase }) => ({
  id, text: phase === "start" ? "오후 3시 본당에서 뵐게요." : "내일 소그룹 모임에 함께해 주세요.", warnings: [],
}));

test("only selected and uniquely sourced notices leave the editor, never custom text or roster data", () => {
  assert.equal(items.length, 2);
  assert.deepEqual(Array.from(items, row => row.phase), ["start", "end"]);
  assert.doesNotMatch(JSON.stringify(items), /김예시|테스트|문가명|함께해 주셔서|기타 안내|영상|206|example/);
  assert.equal(polishSources(original, host, rows, []).length, 0);
  assert.equal(polishCandidates(original, host).length, 3);
  assert.equal(polishCandidates(original, { ...host, instructions: "김예시ㆍ문가명" }).length, 0);
  assert.equal(polishSources(original, host, [...rows, rows[0]], ids).length, 1);
  assert.equal(polishSources(original.replace("만납니다", "김아무개 만나기"), host, rows, ids).length, 1);
  assert.equal(polishSources(original, { ...host, instructions: "문가명 추가" }, rows, ids).length, 0);
});

test("keep transitions, fixed cues and the original order, applying only verified revisions", () => {
  const proposal = applyPolish(original, host, items, [...edits].reverse());
  assert.equal(proposal, original.replace(rows[0].body, edits[0].text).replace(rows.at(-1).body, edits[1].text));
  assert.equal(scriptIssue(host, proposal, rows), undefined);
  assert.equal(applyPolish(original, host, items, [edits[0], edits[0]]), null);
  assert.equal(applyPolish(original, host, items, [{ ...edits[0], id: "99" }, edits[1]]), null);
  assert.equal(applyPolish(original, host, items, [edits[1]]), null);
  for (const bad of [{ text: "오후 4시" }, { text: "수요일 오후 3시" }, { warnings: ["확인"] }, { text: "오후 3시 문가명" },
    { text: "오후 3시\n\n새 광고" }, { text: "오후 3시 [안내]" }]) {
    const partial = applyPolish(original, host, items, [{ ...edits[0], ...bad }, edits[1]]);
    assert.equal(partial, original.replace(rows.at(-1).body, edits[1].text));
  }
});

test("batch action requires approval, claims one edit, checks access again and never writes", async () => {
  let approved = false, revoked = false, claims = 0;
  const calls = [];
  const week = () => ({ editor: !revoked, canImport: true, advertisementsConfirmed: approved,
    basis: { script: "v1" }, materials: { digest: "digest" } });
  const rpc = async (name, params) => {
    if (name === "claim_worship_edit") { claims++; return { data: true }; }
    assert.equal(name, "worship_week");
    assert.deepEqual(Object.keys(params), ["p_day"]);
    return { data: week() };
  };
  const load = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user: { id: "viewer" }, supabase: { rpc } }) },
    "@/lib/sermons": { upcomingSunday: () => day },
    "@/lib/prayer-meetings": { seattleDate: () => day },
    "@/lib/worship-music": {}, "./worship-music": {}, "@/lib/bulletin-worship-sync-server": {},
    "@/lib/worship-sources": { announcements: async () => ({ digest: "digest", rows }) },
    "@/lib/bulletin-generation-server": { rewriteWorshipBatch: async input => {
      calls.push(input);
      if (calls.length > 1) revoked = true;
      return edits;
    } },
  } });
  const { hostDraft } = load("src/app/worship/actions.ts");
  const generate = selected => hostDraft(day, "digest", host, "all", original,
    { kind: "batch", ids: selected, body: "", title: "" });
  assert.equal((await generate(ids)).error, "wwCheckAds");
  approved = true;
  assert.equal((await generate(["99"])).error, "mcNothingToPolish");
  assert.equal(claims, 0);
  assert.equal((await generate(ids)).text, applyPolish(original, host, items, edits));
  assert.equal(claims, 1);
  assert.equal(calls.length, 1);
  assert.equal(JSON.stringify(calls[0]), JSON.stringify({ day, instructions: host.instructions, items }));
  assert.equal((await generate(ids)).error, "wwForbidden");
});
