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

test("announcement action checks active administrator before calling Google and never writes", async () => {
  for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
    for (const status of ["active", "care", "new", "inactive"]) {
      let reads = 0;
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { role, status }, error: null }) };
      const actions = appModuleLoader({ mocks: {
        "next/cache": { revalidatePath() { throw new Error("unexpected write"); } },
        "@/lib/supabase/server": { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "admin-test" } } }) }, from: () => q }) },
        "@/lib/google-sheets": { readGoogleSheetTabCells: async (id, gid) => { reads++; assert.equal(gid, 0); assert.equal(id, "1jxrv_b2DzmjZaXuXz5Lif8f9b226pwplnYpvhZLJgr8"); return { sheetName: "이번주 광고", cells: fixture() }; } },
      } })("src/app/bulletin/actions.ts");
      const result = await actions.loadBulletinAnnouncements();
      const allowed = ["owner", "admin"].includes(role) && ["active", "care"].includes(status);
      assert.equal(reads, allowed ? 1 : 0); assert.equal(Boolean(result.data), allowed);
    }
  }
});
