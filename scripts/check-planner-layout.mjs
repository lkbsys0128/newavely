import assert from "node:assert/strict";

// Exercise the shipped fallback in CI's current Chrome. A user-agent override
// alone would still apply container queries and dynamic viewport units.
export async function applyLegacyLayout(page) {
  await page.evaluate(() => {
    function legacyRules(sheet) {
      for (let i = sheet.cssRules.length - 1; i >= 0; i--) {
        const rule = sheet.cssRules[i];
        if (rule instanceof CSSMediaRule) legacyRules(rule);
        // Chrome 91 computes a max-height containing env() and unknown dvh units as none.
        if (rule.style?.maxHeight?.includes("dvh")) rule.style.maxHeight = "none";
        if (rule instanceof CSSContainerRule || rule.selectorText?.includes(":has(")) sheet.deleteRule(i);
        if (rule instanceof CSSSupportsRule && /^not\s*\((?:container-type:\s*inline-size|height:\s*100dvh)\)$/.test(rule.conditionText)) {
          sheet.deleteRule(i);
          for (const child of Array.from(rule.cssRules).reverse()) sheet.insertRule(child.cssText, i);
        }
      }
    }
    for (const sheet of document.styleSheets) {
      if (!sheet.href || new URL(sheet.href).origin === location.origin) legacyRules(sheet);
    }
  });
}

export async function checkLegacyPlanner(page, profile) {
  await applyLegacyLayout(page);

  async function checkRows(rows) {
    await rows.first().waitFor({ state: "visible" });
    const broken = await rows.evaluateAll(elements => elements.filter(row => {
      const box = row.getBoundingClientRect();
      return box.left < -1 || box.right > document.documentElement.clientWidth + 1 ||
        box.width < 220 || box.height < 43.9 || row.scrollWidth > row.clientWidth + 1;
    }).map(row => {
      const { left, right, width, height } = row.getBoundingClientRect();
      return { text: row.innerText, left, right, width, height, overflow: row.scrollWidth - row.clientWidth };
    }));
    assert.ok(await rows.count(), "Planner rows missing");
    assert.deepEqual(broken, [], "Cramped or overflowing planner rows");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1));
  }

  const board = page.locator('main [data-view="groups"]');
  const member = '[data-profile-id="042abc"]';
  const candidate = page.locator(`button[aria-pressed]:has(${member})`);
  const size = (width, height) => page.setViewportSize({ width, height });
  const placed = board.locator("button:visible").filter({ has: page.locator("[data-profile-id]") });
  for (const [width, height] of [[320, 568], [782, 363], [390, 844]]) {
    await size(width, height);
    await checkRows(placed);
  }
  for (const [name, view] of [[/^미배정 /, "pool"], [/^보류 /, "hold"], [/^순별 /, "groups"]]) {
    await page.getByRole("button", { name, pressed: false }).tap();
    await page.locator(`main [data-view="${view}"]`).waitFor();
  }
  await page.getByText("순원 추가", { exact: true }).first().tap();
  await size(320, 568);
  await checkRows(candidate);
  assert.equal(await candidate.locator(member).evaluate(name => name.getClientRects().length), 1);
  await candidate.tap({ position: { x: 18, y: 20 } });
  const chosen = page.locator(".editor-save-bar button[aria-pressed]:visible");
  await chosen.tap();
  await page.locator('.editor-save-bar button[aria-pressed="true"]:visible').waitFor();
  await size(600, 250);
  // The picker changes padding during rotation, even with reduced motion.
  await page.waitForFunction(() => !document.getAnimations().some(animation =>
    animation instanceof CSSTransition && animation.playState === "running"));
  assert.ok(await chosen.isVisible());
  await checkRows(candidate);
  await profile(candidate.locator(member), { id: "042abc" });
  await size(390, 844);
  assert.equal(await candidate.getAttribute("aria-pressed"), "true");
  await candidate.tap({ position: { x: 18, y: 20 } });
  await candidate.waitFor({ state: "detached" });
  await chosen.tap();
  assert.equal(await candidate.getAttribute("aria-pressed"), "false");
}
