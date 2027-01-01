import assert from "node:assert/strict";

export async function checkP5Accessibility(browser, { base, localOnly }) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" });
  await context.route("**/*", localOnly);
  await context.addCookies([{ url: base, name: "newavely-locale", value: "en" }]);
  const page = await context.newPage();
  page.setDefaultTimeout(60000);
  page.setDefaultNavigationTimeout(120000);
  try {
    await page.goto(base + "/design-preview?view=members&state=participation", { waitUntil: "domcontentloaded" });
    // The nested Help button joins the accessible name only after hydration.
    const heading = page.locator("main").getByRole("heading", { level: 1 }).filter({ visible: true });
    await heading.locator('button[aria-controls="page-help"]:visible:enabled').waitFor();
    assert.equal((await heading.textContent()).trim(), "Members");
    assert.equal(await heading.getByRole("button", { name: "Help", exact: true }).count(), 1);
    assert.equal(await heading.evaluate(el => el.closest("[lang]").lang), "en");
    assert.equal(await page.locator("html").getAttribute("lang"), "en");
    await page.locator("#header-menu-button").click();
    await page.locator("dialog[open] .nav-preferences-toggle").click();
    const preferences = page.locator("dialog[open] .nav-preferences-controls");
    await preferences.locator(".nav-tool-language").click();
    await page.waitForFunction(() => document.documentElement.lang === "ko");
    await preferences.locator(".nav-tool-language").click();
    await page.waitForFunction(() => document.documentElement.lang === "en");
    for (const [size, pixels] of [["larger", 24], ["largest", 32]]) {
      const target = preferences.locator(`button[data-size="${size}"]`);
      await target.click();
      await page.waitForFunction(({ size, pixels }) => document.documentElement.dataset.textSize === size && parseFloat(getComputedStyle(document.documentElement).fontSize) >= pixels - .1, { size, pixels });
      assert.equal(await target.getAttribute("aria-pressed"), "true");
      const rect = await target.boundingBox();
      assert.ok(rect.width >= 44 && rect.height >= 44, "Text-size choice needs a 44px target");
    }
    await page.reload();
    await page.waitForFunction(() => document.documentElement.dataset.textSize === "largest");
    for (const width of [320, 390]) {
      await page.setViewportSize({ width, height: 844 });
      await page.goto(base + "/design-preview?view=member-home", { waitUntil: "domcontentloaded" });
      const date = page.locator('main h1 time:visible').first();
      await date.waitFor();
      const numeric = date.locator('[class*="numeric"]');
      if (await numeric.isVisible()) {
        const measured = await numeric.evaluate(el => {
          const range = new Range();
          range.selectNodeContents(el);
          return { lines: range.getClientRects().length, right: el.getBoundingClientRect().right, viewport: innerWidth };
        });
        assert.equal(measured.lines, 1, "Keep the short date on one line");
        assert.ok(measured.right <= measured.viewport + 1, "Date stays on screen");
      }
      await page.goto(base + "/design-preview?view=attendance", { waitUntil: "domcontentloaded" });
      const dates = page.locator('[class*="sessionList"] time:visible');
      await dates.first().waitFor();
      assert.ok(await dates.evaluateAll(nodes => nodes.every(el => getComputedStyle(el).whiteSpace === "nowrap")), "Keep attendance date tokens together");
    }
    await page.setViewportSize({ width: 320, height: 844 });
    await page.goto(base + "/worship/preview?task=script&view=editor&greeting=1", { waitUntil: "domcontentloaded" });
    await page.locator('[class*="greetingWriter"] > button:visible').waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), "The greeting action must not expand the 320px page at 200% text");
    await page.setViewportSize({ width: 390, height: 844 });
    await context.addCookies([{ url: base, name: "newavely-text-size", value: "default" }]);
    await page.goto(base + "/design-preview?view=group-years&state=leaders", { waitUntil: "domcontentloaded" });
    await page.locator('button[aria-controls="page-help"]:visible:enabled').first().waitFor();
    await page.getByRole("button", { name: "Copy live groups", exact: true }).filter({ visible: true }).first().click();
    await page.locator('[data-pwa-blocked="true"]:visible').first().waitFor();
    let decisions = 0;
    let accept = false;
    page.on("dialog", async dialog => {
      if (dialog.type() === "confirm") decisions++;
      if (accept) await dialog.accept();
      else await dialog.dismiss();
    });
    const original = page.url();
    await page.locator("a.brand:visible").first().click();
    assert.equal(decisions, 1, "Leaving a dirty planner must present one confirmation");
    assert.equal(page.url(), original, "Cancel keeps the draft's page");
    assert.ok(await page.locator('[data-pwa-blocked="true"]:visible').first().isVisible());
    accept = true;
    await page.locator("a.brand:visible").first().click();
    await page.waitForURL(url => url.pathname === "/");
    assert.equal(decisions, 2, "Confirmed departure must navigate");
    // Return to the planner, edit again, then exercise a real same-document
    // history traversal. Next must not unmount the draft before the decision.
    await page.goBack();
    await page.locator('button[aria-controls="page-help"]:visible:enabled').first().waitFor();
    await page.getByRole("button", { name: "Copy live groups", exact: true }).filter({ visible: true }).first().click();
    await page.locator('[data-pwa-blocked="true"]:visible').first().waitFor();
    accept = false;
    const forwardDialog = page.waitForEvent("dialog", { predicate: dialog => dialog.type() === "confirm" });
    await page.evaluate(() => history.forward());
    await forwardDialog;
    await page.waitForURL(original);
    assert.equal(decisions, 3, "History traversal must present one confirmation");
    assert.ok(await page.locator('[data-pwa-blocked="true"]:visible').first().isVisible(), "Cancel keeps the dirty editor mounted");
    accept = true;
    await page.goto(base + "/design-preview?view=groups", { waitUntil: "domcontentloaded" });
    const range = page.locator('[class*="period"] select:visible').first();
    await range.waitFor();
    assert.ok((await range.boundingBox()).height >= 44, "Group period selector needs a 44px target");
    await page.goto(base + "/worship/preview?task=script&view=editor&greeting=1", { waitUntil: "domcontentloaded" });
    const options = page.locator('[class*="writerOptions"] > summary:visible').first();
    await options.waitFor();
    assert.ok((await options.boundingBox()).height >= 44, "Script regeneration disclosure needs a 44px target");
    await page.locator('button[aria-controls="page-help"]:visible:enabled').first().waitFor();
    await page.getByRole("button", { name: "Edit script", exact: true }).filter({ visible: true }).first().click();
    const script = page.locator('[class*="scriptBody"] textarea:visible');
    await script.waitFor();
    const updated = (await script.inputValue()) + "\n테스트 초안";
    await script.fill(updated);
    accept = false;
    const scriptUrl = page.url();
    await page.locator("a.brand:visible").first().click();
    assert.equal(decisions, 4, "Script draft must present one confirmation");
    assert.equal(page.url(), scriptUrl);
    assert.equal(await script.inputValue(), updated, "Cancel preserves typed script");
    accept = true;
    await page.locator("a.brand:visible").first().click();
    await page.waitForURL(url => url.pathname === "/");
    assert.equal(decisions, 5);
    console.log("P5: language switching, saved text scaling, compact dates, touch targets and unsaved planner/script and history navigation passed.");
  } finally {
    await context.close();
  }
}
