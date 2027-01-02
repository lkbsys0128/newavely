import assert from "node:assert/strict";
import { chromium } from "playwright-core";
import { waitForPreviewContent } from "./preview-readiness.mjs";
import { base, withRoutingServer } from "./routing-server.mjs";

const smoke = async (page, path, selector) => {
  const response = await page.goto(base + path, { timeout: 90000, waitUntil: "domcontentloaded" });
  assert.equal(response.status(), 200, path);
  await page.locator(selector).first().waitFor({ timeout: 90000 });
  await waitForPreviewContent(page, path);
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Horizontal overflow: " + path);
};

await withRoutingServer(async () => {
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE
    ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ["--no-sandbox", "--disable-dev-shm-usage"] }
    : { channel: "chrome" });
  try {
    for (const [width, locale] of [[320, "ko"], [1280, "en"]]) {
      const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce", serviceWorkers: "block" });
      const page = await context.newPage();
      await context.addCookies([{ url: base, name: "newavely-locale", value: locale }]);
      await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
      const errors = [];
      page.on("pageerror", error => errors.push(error.message));
      try {
        await smoke(page, "/", ".mx-cover-guest .weekly-edition-link");
        const positions = await page.locator(".mx-cover-guest").evaluate(home => ({
          bulletin: home.querySelector(".weekly-edition-link").getBoundingClientRect().top,
          signIn: home.querySelector("#sign-in").getBoundingClientRect().top,
          install: home.querySelector(".home-screen-install-guide")?.getBoundingClientRect().top,
        }));
        assert.ok(positions.bulletin < positions.signIn);
        if (positions.install) assert.ok(positions.signIn < positions.install);
        await smoke(page, "/guide", "#guide-title");
        assert.equal(await page.locator("main details[open]").count(), 0);
        await page.locator("main details > summary").first().click();
        assert.ok(await page.locator('main details[open] a[href="/#sign-in"]').isVisible());
        await smoke(page, "/links", ".resource-row .resource-external");
        assert.equal(await page.locator(".resource-row > a").first().getAttribute("target"), "_blank");
        for (const date of ["2026-12-06", "2026-12-27"]) {
          await smoke(page, "/bulletin/sermon/" + date, "[data-sermon-reader] h1");
          assert.equal(await page.locator("[data-sermon-reader] header time").getAttribute("datetime"), date);
          assert.equal(await page.locator('[data-sermon-reader] a[href="/bulletin"]').count(), 1);
        }
        await smoke(page, "/privacy#privacy-data", "#privacy-data[open]");
        assert.ok(await page.locator("#privacy-data p").first().isVisible());
        await page.evaluate(() => window.dispatchEvent(new Event("beforeprint")));
        assert.equal(await page.locator("article details:not([open])").count(), 0);
        await page.emulateMedia({ media: "print" });
        assert.ok(await page.locator("#privacy-requests p").first().isVisible());
        await page.emulateMedia({ media: "screen" });
        await page.evaluate(() => window.dispatchEvent(new Event("afterprint")));
        assert.equal(await page.locator("article details[open]").count(), 1);
        // 200% equivalent CSS text zoom on the narrow viewport.
        if (width === 320) {
          await page.evaluate(() => document.documentElement.style.fontSize = "200%");
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Privacy overflows at 200% font size");
        }
        await smoke(page, "/design-preview?view=feedback&state=member-failed", "#feedback-create textarea");
        await page.locator("#feedback-create input[name=title]").fill("Example feedback");
        await page.locator("#feedback-create textarea").fill("A draft to retain");
        await page.locator("#feedback-create button[type=submit]").click();
        await page.locator("#feedback-create [role=alert]").waitFor();
        assert.equal(await page.locator("#feedback-create textarea").inputValue(), "A draft to retain");
        await smoke(page, "/design-preview?view=feedback&state=member", "#feedback-create textarea");
        await page.locator("#feedback-create input[name=title]").fill("Example feedback");
        await page.locator("#feedback-create textarea").fill("A successful draft");
        await page.locator("#feedback-create button[type=submit]").click();
        await page.locator('#feedback-create [role=status][data-pending="false"]').filter({ hasText: /\S/ }).waitFor();
        assert.equal(await page.locator("#feedback-create textarea").inputValue(), "");
        await smoke(page, "/design-preview?view=feedback", 'details[name="feedback-thread"] summary');
        const thread = page.locator('details[name="feedback-thread"]:visible').first();
        await thread.locator("summary").click();
        await thread.locator(":scope[open] > div").waitFor();
        await thread.getByRole("button", { name: locale === "ko" ? "닫기" : "Close", exact: true }).click();
        assert.equal(await thread.evaluate(details => details.open), false);
        assert.equal(await thread.locator("summary").evaluate(el => document.activeElement === el), true);
        await smoke(page, "/worship/preview?task=sermon", 'a[href*="view=sermon"]');
        assert.ok(await page.locator("main").getByText("세상의 빛", { exact: false }).first().isVisible());
        await smoke(page, "/worship/preview?team=music&draft=1", "#worship-music-heading");
        await smoke(page, "/worship/preview/bulletin-sync", "#worship-bulletin-sync");
        await page.locator("#worship-bulletin-sync header button").click();
        await page.locator("#worship-bulletin-sync form input[type=radio]").first().waitFor();
        await page.locator("#worship-bulletin-sync form button[type=submit]").click();
        await page.locator('#worship-bulletin-sync[aria-busy="false"] [role=status] p').first().waitFor();
        await page.locator("#worship-bulletin-sync form").waitFor({state:"hidden"});
        await smoke(page, "/design-preview/data-error?state=deleted", "main textarea[name=note]");
        await page.locator("main button[type=submit]").click();
        await page.locator("main form [role=status]").waitFor();
        assert.deepEqual(errors, []);
        console.log("P3 smoke passed", width, locale);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});
