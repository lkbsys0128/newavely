import assert from "node:assert/strict";
import { base, recordsCookie } from "./routing-server.mjs";

export async function checkPageReturn(browser) {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    await context.addCookies([recordsCookie()]);
    await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    const responses = {
      sessions: { items: [], groupName: "Fixture", groupMembers: Array.from({ length: 16 },
        (_, i) => ({ name: "Member " + i, leader: !i, self: i === 1, avatar: null })) },
      worship_status: { state: "closed" },
      group_prayers: { items: [] },
    };
    let pending;
    await page.route(base + "/api/member-space", async route => {
      const op = route.request().postDataJSON().op;
      if (op === "sessions") await pending;
      await route.fulfill({ json: responses[op] ?? [] });
    });
    const paint = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const measure = () => page.evaluate(() => ({ y: scrollY, max: document.documentElement.scrollHeight - innerHeight,
      overflow: document.documentElement.scrollWidth - innerWidth }));
    const group = "/community?kind=group";
    for (const [path, selector, mode] of [
      ["/design-preview?view=calendar#calendar-list", "#calendar-list"],
      ["/design-preview?view=audit", ".audit-row"],
      ["/design-preview?view=overview", "main h1"],
      ["/community?kind=prayer", "main h1"],
      ["/community", ".mx-worship-toggle"],
      [group, ".mx-group-members"],
      [group, ".mx-group-members", "rotate"],
      [group, ".mx-group-members", "manual"],
    ]) {
      console.log("Checking return", path, mode ?? "same viewport");
      await page.goto(base + path);
      const section = page.locator(selector).first();
      await section.waitFor();
      await page.locator("main h1 button:enabled").first().waitFor({ timeout: 10000 });
      if (path === "/community") {
        await section.tap();
        await page.locator(".mx-worship-panel [role=status]").waitFor();
      }
      if (path === group) {
        await page.locator(".mx-group-prayers summary").first().tap();
        await page.locator(".mx-group-prayers[open]").first().waitFor({ timeout: 3000 });
      }
      await paint();
      await page.evaluate(() => scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * 0.72, behavior: "instant" }));
      await paint();
      const before = await measure();
      assert.ok(before.y > 5, path + " needs a scrollable fixture");
      await page.locator(".brand:visible").first().tap();
      await page.waitForURL(base + "/");
      await page.locator("main h1").first().waitFor({ timeout: 10000 });
      if (mode === "rotate") await page.setViewportSize({ width: 390, height: 844 });
      let release;
      pending = new Promise(resolve => { release = resolve; });
      try {
        await page.goBack();
        await page.waitForURL(base + path);
        await page.locator("main h1").first().waitFor({ timeout: 10000 });
        if (mode === "manual") {
          await page.keyboard.press("Home");
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        }
      } finally {
        release();
      }
      await section.waitFor();
      if (path === group) await page.locator(".mx-group-prayers[open]").first().waitFor({ timeout: 10000 });
      if (path === "/community") {
        await page.locator(".mx-worship-panel [role=status]").waitFor({ timeout: 5000 });
        assert.equal(await section.getAttribute("aria-expanded"), "true");
      }
      await paint();
      const after = await measure();
      const expected = mode === "rotate" ? before.y / before.max * after.max : mode === "manual" ? 0 : before.y;
      assert.ok(Math.abs(after.y - expected) <= 5, JSON.stringify({ path, mode, before, after }));
      assert.ok(after.overflow <= 1, path + " overflow");
    }
    console.log("Page return passed", browser.browserType().name());
  } finally {
    await context.close();
  }
}
