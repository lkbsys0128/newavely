import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { parseAnnouncementCells, allAnnouncementRows, checkAnnouncementLinks } = loadTsModule("../src/lib/bulletin-announcements.ts");
const cells = rows => rows.map(row => row.map(text => ({ text, links: [] })));
const fixture = () => cells([
  ["예배 시작광고"], ["순서", "제목", "세부 내용", "종류", "링크"],
  ["1", "공동체 안내", "첫 번째 줄\n두 번째 줄", "일반", ""], [],
  ["예배 후 광고 (매월 첫째 주)"], ["순서", "제목", "세부 내용", "종류", "링크"],
  ["1", "다음 모임", "모임 내용", "행사", "신청링크"],
]);

test("announcement import preserves sections, sheet order, line breaks and hidden hyperlink targets", () => {
  const data = fixture(); data[6][4].links = ["https://example.com/apply"];
  const result = parseAnnouncementCells(data);
  assert.equal(result.sections.length, 2);
  assert.equal(result.sections[0].rows[0].body, "첫 번째 줄\n두 번째 줄");
  assert.equal(result.sections[1].rows[0].url, "https://example.com/apply");
  assert.equal(result.sections[0].rows[0].person, "");
  assert.equal(result.warnings.length, 0);
  assert.deepEqual(parseAnnouncementCells(data), result);
});

test("announcement import fails closed on missing headers, empty sources, formula errors and oversize rows", () => {
  assert.throws(() => parseAnnouncementCells([]), /가져올 광고/);
  assert.throws(() => parseAnnouncementCells(cells([["Unknown", "data"]])), /열 제목/);
  const data = fixture(); data[2][2].text = "#REF!";
  assert.throws(() => parseAnnouncementCells(data), /수식 오류/);
  data[2][2].text = "x".repeat(10001);
  assert.throws(() => parseAnnouncementCells(data), /너무 깁니다/);
  data[2][2].text = "body"; data[2][1].text = "";
  assert.throws(() => parseAnnouncementCells(data), /제목이 비어/);
});

test("all announcement sections are imported in sheet order regardless of section name", () => {
  const data = fixture();
  data[4][0].text = "에배 후 광고";
  data.push(...cells([["공동체 소식"], [], ["순서", "제목", "세부 내용", "종류", "링크"], ["1", "추가 소식", "소식 내용", "", ""]]));
  const result = parseAnnouncementCells(data);
  assert.deepEqual(Array.from(result.sections, section => section.name), ["예배 시작광고", "에배 후 광고", "공동체 소식"]);
  assert.deepEqual(Array.from(allAnnouncementRows(result), row => row.title), ["공동체 안내", "다음 모임", "추가 소식"]);
  assert.equal(new Set(allAnnouncementRows(result).map(row => row.id)).size, 3);
  assert.deepEqual(allAnnouncementRows(parseAnnouncementCells(data)), allAnnouncementRows(result));
});

test("a title-only announcement is not mistaken for a section; combined limit never silently truncates", () => {
  const data = fixture();
  data.splice(3, 0, ...cells([["", "제목만 있는 광고", "", "", ""]]));
  assert.equal(parseAnnouncementCells(data).sections[0].rows.length, 2);
  const many = fixture();
  for (let i = 0; i < 49; i++) many.push(...cells([[String(i + 2), `공지 ${i}`, "내용", "", ""]]));
  assert.throws(() => parseAnnouncementCells(many), /전체 광고가 50개/);
});

test("unsafe, missing and multiple links are reported without injecting HTML", () => {
  const data = fixture(); data[6][4].links = ["javascript:alert(1)"];
  data[2][1].text = "<script>plain text</script>";
  let result = parseAnnouncementCells(data);
  assert.equal(result.sections[1].rows[0].url, "");
  assert.equal(result.warnings.length, 1);
  assert.equal(result.sections[0].rows[0].title, "<script>plain text</script>");
  data[6][4].links = ["https://example.com/one", "https://example.com/two"];
  result = parseAnnouncementCells(data);
  assert.equal(result.warnings.length, 1);
  assert.equal(result.sections[1].rows[0].url, "");
});

test("a historical dinner RSVP is excluded from a different event before summarization", () => {
  const url = "https://example.org/registration";
  const archive = cells([["제목", "세부 내용", "종류", "링크"], ["새가족 만찬", "private", "", "RSVP"]]);
  archive[1][3].links = [url];
  for (const title of ["성탄 연합 예배", "새가족만찬", "새가족 만찬"]) {
    const data = fixture();
    data[6][1].text = title;
    data[6][4] = { text: "RSVP", links: [url] };
    const result = parseAnnouncementCells(data);
    checkAnnouncementLinks(result, archive);
    const conflict = title === "성탄 연합 예배";
    assert.equal(result.sections[1].rows[0].url, conflict ? "" : url);
    assert.equal(result.warnings.length, conflict ? 1 : 0);
    assert.doesNotMatch(JSON.stringify(result), /private/);
  }
});

function bulletinLoader(role, status, readManagedAnnouncementSnapshot, access = []) {
  const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { role, status }, error: null }) };
  return appModuleLoader({ mocks: {
    "next/cache": { revalidatePath() { throw new Error("unexpected write"); } },
    "@/lib/supabase/server": { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "admin-test" } } }) }, from: () => q }) },
    "@/lib/supabase/individual-access": { readIndividualAccess: async () => access },
    "@/lib/supabase/announcement-snapshot": { readManagedAnnouncementSnapshot },
    "@/lib/google-sheets": { readGoogleSheetTabCells: async () => { throw new Error("unexpected spreadsheet read"); } },
  } })("src/app/bulletin/actions.ts").loadBulletinAnnouncements;
}

const sunday = "2027-01-03";
const approved = { approved: true, digest: "a".repeat(64), parsed: { sections: [
  { name: "예배 후 광고", rows: [{ id: "announcement-1", title: "신년 MT", body: "모임 안내" }] },
], warnings: [] } };

test("only registered managers or delegated readers can load the selected Sunday's approved notices", async () => {
  for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
    for (const status of ["active", "care", "new", "inactive"]) {
      let reads = 0;
      const load = bulletinLoader(role, status, async day => { reads++; assert.equal(day, sunday); return approved; });
      const result = await load(sunday);
      const allowed = ["owner", "admin"].includes(role) && ["active", "care"].includes(status);
      assert.equal(reads, allowed ? 1 : 0);
      assert.equal(result.digest, allowed ? approved.digest : undefined);
      if (!allowed) assert.equal(result.error, "bulletinAdsForbidden");
    }
  }
  const delegated = bulletinLoader("member", "active", async () => approved, ["sheetSync"]);
  assert.equal((await delegated(sunday)).data.sections[0].rows[0].title, "신년 MT");
});

test("missing, empty, pending or failed approval never imports another source", async () => {
  for (const [snapshot, error] of [[null, "bulletinAdsEmpty"], [{ approved: false }, "bulletinAdsPending"],
    [{ ...approved, parsed: { sections: [] } }, "bulletinAdsEmpty"]]) {
    const load = bulletinLoader("admin", "active", async () => snapshot);
    const result = await load(sunday);
    assert.equal(result.error, error);
    assert.equal(result.data, undefined);
  }
  let reads = 0;
  const load = bulletinLoader("admin", "active", async () => { reads++; throw new Error("offline"); });
  for (const day of [undefined, "", "2027-01-05"]) assert.equal((await load(day)).error, "bulletinAdsSunday");
  assert.equal(reads, 0);
  assert.equal((await load(sunday)).error, "bulletinSyncFailed");
  assert.equal(reads, 1);
});

test("worship-to-bulletin sync requires the exact Newavely approval even when a legacy source exists", async () => {
  let source, saved, legacyReads = 0;
  const db = { rpc: async (name, input) => {
    if (name === "read_bulletin_worship_sync") return { data: {
      draft: null, history: null, source: { adsDigest: approved.digest, sermon: null },
    } };
    assert.equal(name, "commit_bulletin_worship_sync");
    saved = input.p_content.sections[1].rows;
    return { data: { version: 1, revision: 1, changed: true } };
  } };
  const { syncBulletinWorshipDraft } = appModuleLoader({
    globals: { crypto, structuredClone },
    mocks: {
      "next/cache": { revalidatePath() {} },
      "./supabase/service-role": { createServiceRoleClient: () => db },
      "./supabase/announcement-snapshot": { readManagedAnnouncementSnapshot: async () => source },
      "./worship-sources": { effectiveAnnouncements: async () => { legacyReads++; return approved; } },
      "./prayer-meetings": { seattleDate: () => sunday },
      "./sermons": { upcomingSunday: () => sunday },
    },
  })("src/lib/bulletin-worship-sync-server.ts");
  for (source of [null, { approved: false }, { ...approved, digest: "b".repeat(64) }]) {
    const result = await syncBulletinWorshipDraft(sunday);
    assert.equal(result.view.adsUnavailable, true);
    assert.equal(saved, undefined);
  }
  source = { ...approved, parsed: { sections: [{ rows: [{ ...approved.parsed.sections[0].rows[0],
    url: "https://example.com", person: "", standing: false, image: "" }] }] } };
  const result = await syncBulletinWorshipDraft(sunday);
  assert.equal(result.view?.updated, 1);
  assert.equal(saved[0].title, "신년 MT");
  assert.equal(saved[0].url, "");
  assert.equal(legacyReads, 0);
});
