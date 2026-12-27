import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const { rosterSuggestions, appendRoster } = load("src/lib/worship-rosters.ts");
const { hostFields } = load("src/lib/worship-mc.ts");
const day = "2027-01-03";
const closing = (title, body) => ({ phase: "end", title, body });

test("closing lists preserve order, normalize honorifics and deduplicate within each category", () => {
  const suggestions = rosterSuggestions([
    closing("1월 생일 축하", "• 명단：김예시 형제님ㆍ이가명 자매\r\n생일자: 김예시"),
    closing("새 가족 안내", "- 등록 새가족: 김예시\n새가족 과정 수료자: 박예시님"),
    closing("지난달 성경 통독 완료자", "대상자: 최가명"),
  ]);
  assert.deepEqual(structuredClone(suggestions), [
    { key: "birthdays", name: "김예시" },
    { key: "birthdays", name: "이가명" },
    { key: "guests", name: "김예시" },
    { key: "graduates", name: "박예시" },
    { key: "readers", name: "최가명" },
  ]);
});

test("ignore opening notices, prose, ambiguous or conflicting labels and whole invalid lists", () => {
  const rows = [
    { phase: "start", title: "생일자", body: "명단: 김예시" },
    closing("행사 안내", "생일자: 김예시"),
    closing("생일 및 새가족", "명단: 김예시"),
    closing("생일 축하", "새가족: 이가명\n김예시를 축하합니다.\n담당: 최가명"),
    ...["확인중", "미정", "1월 3일", "A. Example", "김예시(담당)"].map(value =>
      closing("새가족", "이름: 이가명, " + value)),
  ];
  assert.equal(rosterSuggestions(rows).length, 0);
});

test("suggestions stop at 100 distinct names across announcements", () => {
  const names = Array.from({ length: 105 }, (_, i) => "가" + String.fromCharCode(0xac00 + i));
  const suggestions = rosterSuggestions([
    closing("생일자", "명단: " + names.slice(0, 50).join(", ")),
    closing("생일자", "명단: " + names.slice(45).join(", ")),
  ]);
  assert.deepEqual(Array.from(suggestions, row => row.name), names.slice(0, 100));
});

test("only append selected new names and preserve the editor's existing text", () => {
  const host = Object.freeze({ ...hostFields(day), guests: "김예시 형제님·이가명", readers: "최가명" });
  const selected = [
    { key: "guests", name: "김예시" }, { key: "guests", name: "박예시" },
    { key: "guests", name: "박예시" }, { key: "birthdays", name: "김예시" },
    { key: "readers", name: "최가명" },
  ];
  const patch = appendRoster(host, selected);
  assert.deepEqual({ ...patch }, { guests: "김예시 형제님·이가명, 박예시", birthdays: "김예시" });
  assert.deepEqual({ ...appendRoster({ ...host, ...patch }, selected) }, {});
});

function setup() {
  const week = { editor: true, canImport: true, advertisementsConfirmed: true,
    materials: { digest: "digest", managedAds: false }, basis: { script: "v1" } };
  const state = { week, user: { id: "editor" }, digest: "digest", reads: [], checks: 0 };
  const rpc = async (name, params) => {
    assert.equal(name, "worship_week");
    assert.deepEqual({ ...params }, { p_day: day });
    state.checks++;
    return { data: week };
  };
  const source = kind => async date => {
    state.reads.push([kind, date]);
    state.afterRead?.();
    return { digest: state.digest, rows: [closing("생일자", "명단: 김예시")] };
  };
  const loadAction = appModuleLoader({ mocks: {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ user: state.user, supabase: { rpc } }) },
    "@/lib/sermons": { upcomingSunday: () => day },
    "@/lib/prayer-meetings": { seattleDate: () => day },
    "./worship-music": {},
    "@/lib/worship-sources": { announcements: source("sheet"), effectiveAnnouncements: source("managed") },
  } });
  const { readClosingNames } = loadAction("src/app/worship/script-rosters.ts");
  state.read = (date = day, digest = "digest", basis = "v1") => readClosingNames(date, digest, basis);
  return state;
}

test("the action never fetches names without current editor access, approval and matching inputs", async () => {
  const state = setup();
  const { read, week } = state;
  state.user = null;
  assert.equal((await read()).error, "wwForbidden");
  state.user = { id: "editor" };
  for (const args of [["2026-12-27"], [day, "stale"], [day, "digest", "old"]]) {
    assert.equal((await read(...args)).error, "wwCheckAds");
  }
  for (const key of ["editor", "canImport", "advertisementsConfirmed"]) {
    week[key] = false;
    assert.equal((await read()).error, "wwCheckAds");
    week[key] = true;
  }
  for (const key of ["sheetPending", "sheetError"]) {
    week.materials[key] = true;
    assert.equal((await read()).error, "wwCheckAds");
    week.materials[key] = false;
  }
  assert.deepEqual(state.reads, []);
});

test("the action reads the approved source and checks the week again before returning names", async () => {
  const state = setup();
  for (const managed of [false, true]) {
    state.week.materials.managedAds = managed;
    assert.deepEqual(structuredClone(await state.read()), { candidates: [{ key: "birthdays", name: "김예시" }] });
  }
  assert.deepEqual(state.reads, [["sheet", day], ["managed", day]]);
  assert.equal(state.checks, 4);
});

test("never release names after a change of source, access, approval or script during retrieval", async () => {
  for (const change of [
    state => { state.digest = "new"; },
    state => { state.week.editor = false; },
    state => { state.week.advertisementsConfirmed = false; },
    state => { state.week.basis.script = "v2"; },
    state => { state.week.materials.managedAds = true; },
  ]) {
    const state = setup();
    state.afterRead = () => change(state);
    assert.deepEqual({ ...await state.read() }, { error: "wwSheetChanged" });
  }
});
