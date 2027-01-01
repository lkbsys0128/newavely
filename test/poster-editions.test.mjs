import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const dir = "../src/app/worship/announcements/";
const { layout, prepareSlides, slideFonts, suggest, themes } = loadTsModule(dir + "slide-design.ts");
const { projectFile, readProject } = loadTsModule(dir + "studio-project.ts");
const { validPlan } = loadTsModule("../src/lib/poster-plan.ts");
const { compositions } = loadTsModule(dir + "slide-variants.ts");
const day = "2027-02-07";
const samples = [
  ["월간 토요 기도회", "dawn"], ["성경 통독 참여", "scripture"],
  ["예배운영팀 모집", "recruit"], ["단기 선교", "mission"],
  ["일대일 제자양육", "course"], ["생일 축하", "birthday"],
  ["새가족 만찬", "table"], ["선교 헌금", "giving"],
];
const drafts = prepareSlides(samples.map(([title]) => ({
  title, phase: "start", body: "첫 줄\n다음 줄", category: "일반", url: "",
})),day);

test("Sunday subjects select specific art before generic worship, greetings or recruiting", () => {
  assert.equal(Object.keys(themes).length, 16);
  for (const [title, theme] of samples) {
    assert.equal(suggest(title), theme);
    assert(slideFonts(theme, true).length >= 3);
    const art = readFileSync("public/newave/slides/print/" + theme + ".webp");
    assert.equal(art.toString("ascii",8,12), "WEBP");
  }
  for (const [title, theme] of [["교사 모집","recruit"],["팀 리크루팅","recruit"],
    ["아웃리치 연합기도회","dawn"],["셰어링 스낵","table"],["일대일 양육자 모집","course"],
    ["새가족 환영","flowers"],["순 개편","group"],["전출","letter"],["주일 연합예배","night"]])
    assert.equal(suggest(title),theme);
});

test("all new originals and variants preserve measured copy and reserve a clear QR square", () => {
  const ctx = { font: "", measureText(value) {
    const px = Number(this.font.match(/(\d+)px/)[1]);
    const width = value.length * px * .75;
    return { width, actualBoundingBoxAscent: .75 * px, actualBoundingBoxDescent: .2 * px,
      actualBoundingBoxLeft: 0, actualBoundingBoxRight: width };
  } };
  for (const slide of drafts) for (const composition of compositions) for (const large of [true,false]) {
    const input = { ...slide, composition, url: "https://example.org" };
    const block = layout(ctx,input,large);
    assert.ok(block, slide.theme + composition);
    assert.equal(block.parts.flatMap(p => p.positions.map(v => v.line)).slice(-2).join("|"),"첫 줄|다음 줄");
    const [x,y,size] = block.qr;
    assert(size >= 336 && x >= 115 && x+size <= 1805 && y >= 65 && y+size <= 990);
    for (const part of block.parts) {
      ctx.font = part.family;
      for (const line of part.positions) {
        const m = ctx.measureText(line.line);
        const right = line.x+m.width, top = line.y-m.actualBoundingBoxAscent, bottom = line.y+m.actualBoundingBoxDescent;
        assert(line.x >= 114 && right <= 1806 && top >= 64 && bottom <= 991,slide.theme);
        assert(right <= x || line.x >= x+size || top >= y+size || bottom <= y,slide.theme);
      }
    }
    assert.equal(layout(ctx,{...input,body:"가".repeat(600)},large),null);
  }
});

test("private projects and public plans accept new themes but cannot restore approvals or external assets", () => {
  for (const composition of compositions) {
    const deck = drafts.map(s => ({ ...s, composition, checked: true }));
    const restored = readProject(projectFile(day, 9, deck, false),day,9,drafts);
    for (const [i, slide] of restored.slides.entries()) {
      assert.equal(slide.theme,samples[i][1]);
      assert.equal(slide.checked,false);
      assert(validPlan({day,revision:9,theme:slide.theme,composition}));
    }
  }
  for (const theme of ["constructor","__proto__","../dawn",["table"]])
    assert(!validPlan({day,revision:9,theme,composition:"print"}));
});

test("automatic bulletin posters use the reader typeface without changing studio layouts", () => {
  const ctx = { font: "", measureText(value) {
    const size = Number(this.font.match(/(\d+)px/)[1]);
    return { width: value.length * size * .7, actualBoundingBoxLeft: 0,
      actualBoundingBoxRight: value.length * size * .7, actualBoundingBoxAscent: size * .8, actualBoundingBoxDescent: size * .2 };
  } };
  for (const draft of drafts) {
    const bulletin = layout(ctx, { ...draft, typography: "bulletin" });
    const studio = layout(ctx, draft);
    assert.ok(bulletin.parts.every(p => p.family.includes("BulletinSans")));
    assert.ok(studio.parts.every(p => !p.family.includes("BulletinSans")));
  }
});
