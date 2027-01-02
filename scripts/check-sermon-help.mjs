import assert from "node:assert/strict";
import { applyLegacyLayout } from "./check-planner-layout.mjs";
import { base, sermonPreviewCookie } from "./routing-server.mjs";

async function checkButton(button, label) {
  const target = await button.evaluate(el => {
    const box = el.getBoundingClientRect();
    const heading = el.closest("h1").getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return {
      x, y, width: box.width, height: box.height, top: box.top, bottom: box.bottom,
      rightGap: heading.right - box.right, overflow: document.documentElement.scrollWidth - innerWidth,
      visible: [box.top + 2, y, box.bottom - 2].every(py => el.contains(document.elementFromPoint(x, py))),
    };
  });
  const message = label + " " + JSON.stringify(target);
  assert.ok(target.width >= 44 && target.height >= 44 && target.visible, message);
  assert.ok(Math.abs(target.rightGap) <= 1 && target.overflow <= 1, message);
  return target;
}

export async function checkSermonHelp(browser) {
  const chrome = browser.browserType().name() === "chromium";
  for (const [locale, legacy] of [["ko", false], ["en", chrome]]) {
    const portrait = { width: 320, height: 568 };
    const landscape = { width: 568, height: 320 };
    const context = await browser.newContext({ viewport: portrait, isMobile: true, hasTouch: true,
      reducedMotion: "reduce", serviceWorkers: "block" });
    try {
      context.setDefaultTimeout(15000);
      context.setDefaultNavigationTimeout(60000);
      await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
      await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
      await context.addCookies([{ url: base, name: "newavely-locale", value: locale },
        { url: base, name: "newavely-text-size", value: "largest" }]);
      const page = await context.newPage();
      for (const draft of [false, true]) {
        if (draft) await context.addCookies([sermonPreviewCookie()]);
        await page.goto(base + "/bulletin/sermon/2027-01-03" + (draft ? "?preview=1" : ""));
        await page.locator(draft ? "[data-sermon-preview]" : "[data-sermon-notice]").waitFor();
        const help = page.locator('main h1 button[aria-controls="page-help"]:enabled');
        await help.waitFor();
        assert.equal(await page.locator("html").getAttribute("data-text-size"), "largest");
        if (legacy) await applyLegacyLayout(page);
        for (const viewport of [portrait, landscape, portrait]) {
          await page.setViewportSize(viewport);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          // Test the initial viewport. Locator.tap() can scroll an obscured control into view.
          const point = await checkButton(help, JSON.stringify({ locale, legacy, draft, viewport }));
          await page.touchscreen.tap(point.x, point.y);
          await page.locator("#page-help[open] button").first().tap();
          await page.locator("#page-help[open]").waitFor({ state: "hidden" });
        }
      }
    } finally {
      await context.close();
    }
  }
}
