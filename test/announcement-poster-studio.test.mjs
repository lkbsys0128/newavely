import assert from "node:assert/strict";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";

const base = "../src/app/worship/announcements/";
const { projectFile, readProject, changeSlide } = loadTsModule(base + "studio-project.ts");
const { choices } = loadTsModule(base + "slide-variants.ts");
const { layout } = loadTsModule(base + "slide-design.ts");
const { posterPairs, applyPosters, validPlan } = loadTsModule("../src/lib/poster-plan.ts");
const day = "2026-12-27";
const slide = { title: "MT", body: "예배 후 신청", phase: "start", theme: "trip", url: "https://example.com",
  composition: "arch", review: true, checked: true, posterDay: day };
const row = { id: "public", title: "MT", body: "공개된 안내", url: "", person: "", image: "", standing: false };
const plan = { id: row.id, index: 0, theme: "trip", composition: "arch" };

test("season and last approval change order without losing a candidate", () => {
  assert.equal(choices(day)[0], "print");
  assert.equal(choices("2027-04-04")[0], "paper");
  assert.equal(choices("2027-07-04")[0], "arch");
  assert.equal(choices(day, "print").at(-1), "print");
  assert.equal(new Set(choices(day, "paper")).size, 3);
});

test("alternate prints reserve the QR area, preserve all lines and block overflow", () => {
  const ctx = { measureText(text) { return { width: text.length * 42 }; } };
  for (const composition of ["arch", "paper"]) {
    const deck = { ...slide, composition, body: "첫 줄\n둘째 줄" };
    const block = layout(ctx, deck);
    assert.equal(block.parts.flatMap(p => p.positions.map(l => l.line)).join("|"), "MT|첫 줄|둘째 줄");
    assert(block.parts.every(p => p.positions.every(l => l.x > 0 && l.x + ctx.measureText(l.line).width < block.qr[0])));
    assert.equal(layout(ctx, { ...deck, body: "가".repeat(600) }), null);
  }
});

test("opening and editing projects never restore an approval, foreign link, phase or remote photo", () => {
  const raw = projectFile(day, 7, [slide], false);
  assert(!raw.includes("https://"));
  const copy = JSON.parse(raw);
  Object.assign(copy.slides[0], { url: "https://other.example", phase: "end", checked: true });
  const imported = readProject(JSON.stringify(copy), day, 7, [slide]).slides[0];
  assert.equal(imported.checked, false);
  assert.equal(imported.url, slide.url);
  assert.equal(imported.phase, slide.phase);
  assert.equal(changeSlide(slide, { title: "B" }, slide).checked, false);
  assert.throws(() => readProject(raw, day, 8, [slide]));
  assert.throws(() => readProject(raw, "2027-01-03", 7, [slide]));
  copy.slides[0].photo = "https://remote.example";
  assert.throws(() => readProject(JSON.stringify(copy), day, 7, [slide]));
});

test("only unique, same-title matches accept designs, preserving manual images and public copy", () => {
  assert.equal(posterPairs(["MT"], [{ ...row, title: "뉴웨이브 MT" }]).length, 1);
  assert.equal(posterPairs(["MT", "뉴웨이브 MT"], [row]).length, 0);
  assert.equal(posterPairs(["리더 MT"], [row]).length, 0);
  assert.equal(posterPairs(["MT","M T"], [row]).length, 0);
  assert.equal(posterPairs(["MT"], [row, { ...row, id: "another" }]).length, 0);
  assert.equal(posterPairs(["MT"], [{ ...row, image: "https://example.com/logo.png" }]).length, 0);
  const [result] = applyPosters(day, 7, ["MT"], [row], [plan]);
  assert.equal(result.url, "");
  assert.equal(result.body, row.body);
  assert.equal(result.poster.composition, "arch");
  assert(!row.poster);
  assert(!validPlan({ ...plan, day, revision: 7, background: "https://example.com/photo" }));
  for (const patch of [{ index: 1 }, { id: "bad" }, { theme: "__proto__" }, { composition: "unknown" }]) {
    assert.throws(() => applyPosters(day, 7, ["MT"], [row], [{ ...plan, ...patch }]));
  }
});

function server({ manager = true, revision = 7, visible = true, approved = true, bulletinRow = row } = {}) {
  const writes = [];
  const supabase = { rpc: async name => {
    if (name === "get_bulletin_history") return { data: [{ event_date: day, draft_title: "주보", version: 4,
      draft_content: { sections: [{}, { visible, rows: [bulletinRow] }] } }] };
    if (name === "read_weekly_announcements") return { data: { day, revision, approved, approvedAt: "ok",
      rows: [{ ...slide, title: bulletinRow.title, body: "내부 문구", category: "" }] } };
    throw Error(name);
  }};
  const mocks = {
    "@/lib/supabase/request-auth": { getRequestAuth: async () => ({ supabase, user: { id: "caller" } }) },
    "@/lib/supabase/current-member-row": { readCurrentMemberRow: async () => ({ data: { role: manager ? "admin" : "member" } }) },
    "@/lib/bulletin": { canManageBulletin: member => member.role === "admin" },
    "@/lib/bulletin-content": { validBulletinContent: () => true },
    "./slide-action": { checkSlideApproval: async () => "ok" },
    "@/app/bulletin/actions": { saveWebBulletin: async data => { writes.push(data); return { ok: true }; } },
  };
  return { writes, actions: createPrayerModuleLoader({ mocks })("src/app/worship/announcements/poster-action.ts") };
}

test("studio stages a versioned draft only and protects existing approvals, hidden rows and personal announcements", async () => {
  const { actions, writes } = server();
  assert.equal(await actions.stagePosterDesigns(day, 7, 4, [plan]), true);
  assert.equal(writes[0].publish, false);
  assert.equal(writes[0].version, 4);
  assert(!JSON.stringify(writes).includes("내부 문구"));
  assert.equal(await actions.stagePosterDesigns(day, 7, 3, [plan]), false);
  for (const opts of [{ manager: false }, { revision: 8 }, { approved: false }, { visible: false }]) {
    const denied = server(opts);
    assert.equal(await denied.actions.readPosterTargets(day, 7), null);
    assert.equal(await denied.actions.stagePosterDesigns(day, 7, 4, [plan]), false);
    assert.equal(denied.writes.length, 0);
  }
  const personal = server({ bulletinRow: { ...row, title: "새가족 소개", body: "비공개 명단" } });
  const targets = await personal.actions.readPosterTargets(day, 7);
  assert.equal(targets.targets[0].personal, true);
  assert(!JSON.stringify(targets).includes("비공개"));
  assert.equal(await personal.actions.stagePosterDesigns(day, 7, 4, [{ ...plan,
    background: "/api/bulletin-image?path=00000000-0000-0000-0000-000000000000.jpg" }]), false);
});
