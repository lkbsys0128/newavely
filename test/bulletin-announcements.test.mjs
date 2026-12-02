import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { parseAnnouncementCells } = loadTsModule("../src/lib/bulletin-announcements.ts");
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
});

test("announcement action checks active administrator before calling Google and never writes", async () => {
  for (const role of ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"]) {
    for (const status of ["active", "care", "new", "inactive"]) {
      let reads = 0;
      const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: { role, status }, error: null }) };
      const module = appModuleLoader({ mocks: {
        "next/cache": { revalidatePath() { throw new Error("unexpected write"); } },
        "@/lib/supabase/server": { createClient: async () => ({ auth: { getUser: async () => ({ data: { user: { id: "admin-test" } } }) }, from: () => q }) },
        "@/lib/google-sheets": { readGoogleSheetTabCells: async (id, gid) => { reads++; assert.equal(gid, 0); assert.equal(id, "1jxrv_b2DzmjZaXuXz5Lif8f9b226pwplnYpvhZLJgr8"); return { sheetName: "이번주 광고", cells: fixture() }; } },
      } })("src/app/bulletin/actions.ts");
      const result = await module.loadBulletinAnnouncements();
      const allowed = ["owner", "admin"].includes(role) && ["active", "care"].includes(status);
      assert.equal(reads, allowed ? 1 : 0); assert.equal(Boolean(result.data), allowed);
    }
  }
});
