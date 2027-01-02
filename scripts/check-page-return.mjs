import assert from "node:assert/strict";
import { base, recordsCookie } from "./routing-server.mjs";

// Locator.tap can scroll the page before touching the sticky header.
async function tapHome(page) {
  const box = await page.locator(".brand:visible").first().boundingBox();
  assert.ok(box);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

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
    page.setDefaultNavigationTimeout(60000);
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
      [group, ".mx-group-members", "slow"],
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
      await tapHome(page);
      await page.waitForURL(base + "/");
      await page.locator("main h1").first().waitFor({ timeout: 10000 });
      if (mode === "rotate") await page.setViewportSize({ width: 390, height: 844 });
      let release;
      pending = new Promise(resolve => { release = resolve; });
      try {
        await page.goBack();
        await page.waitForURL(base + path);
        await page.locator("main h1").first().waitFor({ timeout: 10000 });
        // Keep the real session read pending past the former five-second cutoff.
        if (mode === "slow") {
          await page.locator("main [data-return-loading]").first().waitFor();
          await page.waitForTimeout(6500);
        }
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
    await checkNestedReturn(page, paint, measure);
    console.log("Page return passed", browser.browserType().name());
  } finally {
    await context.close();
  }
}

async function checkNestedReturn(page, paint, measure) {
  const member = page.getByRole("region", { name: /^(멤버별|By member)$/ }).locator("button[aria-expanded]").nth(2);
  const template = page.locator(".prayer-template-controls");
  const row = page.locator(".prayer-row-summary").nth(1);
  const songs = page.locator("#worship-song-files");
  const song = songs.locator("button[aria-expanded]").first();
  for (const [path, target, strip] of [
    ["/design-preview?view=attendance&eventId=worship-0#attendance-members", member],
    ["/design-preview?view=prayer-reader&edit=1&state=edit", row],
    ["/worship/preview?team=service&view=team", song],
    ["/design-preview?view=members", page.locator('[data-return-scroll="members"]'), true],
    ["/design-preview?view=new-family", page.locator('[data-return-scroll="family-stages"]'), true],
  ]) {
    console.log("Checking nested return", path);
    await page.goto(base + path);
    await page.locator("main h1 button:enabled").first().waitFor();
    if (target === row) await template.locator("summary").first().tap();
    if (target === song) await songs.locator("summary").first().tap();
    await target.waitFor();
    await target.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    if (strip) {
      await target.evaluate(el => el.scrollTo({ left: el.scrollWidth, behavior: "instant" }));
    } else {
      await target.tap(target === member ? { position: { x: 18, y: 22 } } : {});
    }
    const ready = async () => {
      if (target === row) await template.locator("select:enabled").waitFor();
      if (target === song) await songs.locator("details[open] div[id]:not([hidden]) ol").first().waitFor();
      if (!strip) assert.equal(await target.getAttribute("aria-expanded"), "true", path);
      await paint();
    };
    await ready();
    const left = await target.evaluate(el => el.scrollLeft);
    if (strip) assert.ok(left > 10, path + " needs horizontal overflow");
    const before = await measure();
    await tapHome(page);
    await page.waitForURL(base + "/");
    await page.locator("main h1").first().waitFor();
    await page.goBack();
    await page.waitForURL(base + path);
    await target.waitFor();
    await paint();
    await ready();
    const after = await measure();
    assert.ok(Math.abs(after.y - before.y) <= 5, JSON.stringify({ path, before, after }));
    assert.ok(after.overflow <= 1, path);
    if (strip) assert.ok(Math.abs(await target.evaluate(el => el.scrollLeft) - left) <= 1, path);
  }
}
