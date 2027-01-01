import assert from "node:assert/strict";
import { checkLegacyPlanner } from "./check-planner-layout.mjs";
import { base } from "./routing-server.mjs";

// Use touch for nested actions so an accidental hover cannot make a missing tap handler pass.
export async function checkProfileNames(browser) {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    await context.addCookies([{ url: base, name: "newavely-locale", value: "ko" }]);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.setDefaultNavigationTimeout(45000);
    const errors = [], requests = [];
    page.on("pageerror", error => errors.push(error.message));
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    await page.route(base + "/api/member-card", route => {
      const body = route.request().postDataJSON();
      requests.push(body);
      return route.fulfill({ json: { name: body.name || "테스트 멤버", group: "믿음순", ministries: ["찬양팀"], message: "카드 확인" } });
    });
    const panel = page.locator("[data-profile-panel]");
    const dialog = page.locator("dialog[open]");
    const byName = (row, name) => row.locator(`[data-profile-name="${name}"]`);
    const text = value => page.getByText(value, { exact: true });
    async function visit(view) {
      const path = view.startsWith("/") ? view : "/design-preview?view=" + view;
      const response = await page.goto(base + path);
      assert.equal(response.status(), 200, path);
      await page.locator("main").first().waitFor();
    }
    async function profile(name, expected, hover = false) {
      const url = page.url();
      assert.ok(await name.evaluate(node=>{
        if(node.tagName!=="BUTTON" || node.classList.contains("member-avatar-trigger")) return true;
        const r=node.getBoundingClientRect();
        return r.height>=44 && r.width>=44;
      }), "Standalone profile action must be at least 44px");
      const before = requests.length;
      if (hover) await name.hover();
      else await name.tap();
      await panel.getByText("카드 확인").waitFor();
      assert.deepEqual(requests.slice(before), [expected], url);
      assert.equal(await panel.count(), 1);
      assert.equal(page.url(), url);
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), url);
      const close = panel.locator("header button");
      assert.ok(await close.evaluate(button => {
        const { top, bottom, left, right } = button.getBoundingClientRect();
        return top >= 0 && bottom <= innerHeight && left >= 0 && right <= innerWidth;
      }), "Profile close button outside viewport: " + url);
      await close.tap();
      await panel.waitFor({ state: "detached" });
    }

    await visit("/worship/preview");
    await text("현재 담당자 설정").tap();
    const manager = page.locator("details[open]").filter({ hasText: "현재 담당자 설정" });
    const music = manager.getByRole("button", { name: "찬양곡 선정", exact: true });
    await profile(byName(manager, "이하람"), { name: "이하람" });
    assert.equal(await music.getAttribute("aria-pressed"), "false");
    await music.tap();
    await profile(byName(manager.locator("p"), "이하람"), { name: "이하람" });
    await manager.getByRole("searchbox").fill("김예시");
    await manager.getByRole("button", { name: "검색", exact: true }).tap();
    const choose = manager.getByRole("button", { name: /선택 · 김예시/ });
    await profile(byName(manager, "김예시"), { id: "sample-1" });
    assert.equal(await choose.getAttribute("aria-pressed"), "false");
    await choose.tap();
    await profile(byName(manager.locator("strong"), "김예시"), { id: "sample-1" });
    assert.equal(await choose.getAttribute("aria-pressed"), "true");
    await text("현재 담당자 설정").tap();
    await text("수정").first().tap();
    await page.locator("summary").filter({ hasText: "기도자 순번" }).tap();
    const rotation = page.locator("fieldset small").filter({ hasText: "이번 주 대표기도" });
    await profile(byName(rotation, "이하람"), { name: "이하람" });
    await profile(byName(rotation, "김예시"), { name: "김예시" });

    await visit("group-years&state=review");
    await page.locator(".editor-save-bar button:visible").last().tap();
    const roster = dialog.locator("details");
    await profile(byName(roster, "강가온"), { id: "000abc" });
    await profile(byName(roster, "전가온"), { id: "042abc" });
    await visit("group-years&state=restore");
    await page.getByLabel("편성 연도와 기록").selectOption("demo");
    await text("복원 검토").tap();
    await profile(byName(dialog, "한지우"), { name: "한지우" });

    await visit("members");
    // Match the accessible action, not any inactive duplicate text in a hidden view.
    const bulkEdit = page.getByRole("button", { name: "일괄 수정", exact: true });
    await bulkEdit.tap();
    await dialog.locator('label:has([data-profile-id="m-2"]) input').check();
    await dialog.locator("button.primary-button").tap();
    await dialog.locator('select:has(option[value="none"])').selectOption("none");
    await profile(byName(dialog.getByRole("alert"), "박서준"), { id: "m-2" });
    assert.ok(await dialog.locator("button.primary-button").isDisabled());

    await visit("audit");
    await profile(byName(page.locator(".audit-row").first(), "이하늘"), { id: "target-1" });
    await visit("sermons&state=long");
    await profile(byName(page, "박예시"), { name: "박예시" });
    assert.equal(await page.locator("[data-profile-name]").filter({ hasText: /Guest/ }).count(), 0);

    for (const state of ["member", "guest", "pending"]) {
      await visit("member-bulletin&state=" + state);
      const before = requests.length;
      for (const name of ["이예시 형제", "박예시 자매"]) {
        const person = text(name);
        assert.ok(await person.evaluate(el => el.childElementCount === 0 && !el.closest("button, a, [data-profile-name], [data-profile-id]")));
        await person.tap();
        assert.equal(await panel.count(), 0);
      }
      assert.equal(requests.length, before);
      await page.locator(".web-bulletin-reader-nav button").nth(1).tap();
      await page.locator("section:visible button").filter({ hasText: "공동체 소식" }).first().tap();
      await dialog.getByText(/김하은/).first().waitFor();
      assert.equal(await dialog.locator("[data-profile-name]").count(), state === "member" ? 1 : 0);
      if (state === "member") {
        await profile(byName(dialog, "김하은"), { name: "김하은" });
        assert.ok(await dialog.isVisible());
      }
    }

    await visit("group-years&state=board");
    await checkLegacyPlanner(page, profile);

    await page.setViewportSize({ width: 1280, height: 900 });
    await visit("group-years&state=board");
    await text("순원 추가").first().tap();
    const candidate = page.locator('button[aria-pressed]:has([data-profile-id="042abc"])');
    await candidate.tap({ position: { x: 18, y: 20 } });
    const pick = page.locator('main aside [data-profile-id="042abc"]');
    await profile(pick, { id: "042abc" });
    assert.equal(await candidate.getAttribute("aria-pressed"), "true");
    await page.locator("main aside").getByRole("button", { name: "선택 해제 · 전가온", exact: true }).tap();
    assert.equal(await candidate.getAttribute("aria-pressed"), "false");

    await visit("attendance&eventId=worship-0");
    await page.locator('button:has([data-profile-id="fixture-1"])').first().hover({ position: { x: 3, y: 4 } });
    await profile(byName(page.locator("[data-attendance-hover]"), "박예시"), { id: "fixture-1" }, true);
    assert.equal(await dialog.count(), 0);
    assert.deepEqual(errors, []);
    console.log("Profile names, independent actions and guest boundaries passed");
  } finally {
    await context.close();
  }
}
