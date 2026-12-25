import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const url = process.env.UI_URL || "http://127.0.0.1:3178";
assert.equal(new URL(url).hostname, "127.0.0.1", "Only local synthetic fixtures are allowed");
const output = "output/data-errors";
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const results = [];
try {
  for (const width of [320, 390, 1440]) for (const locale of ["ko", "en"]) for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    await context.route("**/*", route => new URL(route.request().url()).origin === new URL(url).origin && ["GET", "HEAD"].includes(route.request().method()) ? route.continue() : route.abort());
    await context.addCookies([{ name: "newavely-locale", value: locale, url }]);
    await context.addInitScript(theme => {
      localStorage.setItem("newavely-theme", theme);
      localStorage.setItem("newavely-seasonal-personal-v1", "off");
    }, theme);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    for (const state of ["unavailable", "deleted", "inactive"]) {
      await page.goto(`${url}/design-preview/data-error?state=${state}`);
      await page.locator(`main[lang="${locale}"] [role="alert"]`).waitFor();
      assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
      assert.equal(await page.locator("main form").count(), state === "deleted" ? 1 : 0);
      if (state === "deleted") {
        await page.locator("main textarea").fill("Synthetic restoration note");
        assert.equal(await page.locator("main textarea").inputValue(), "Synthetic restoration note");
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
      const content = await page.locator("main").innerText();
      assert.doesNotMatch(content, /GRANT SELECT|permission denied for table|Supabase|42501/);
      await page.screenshot({ path: `${output}/${width}-${locale}-${theme}-${state}.png`, fullPage: true });
    }
    assert.deepEqual(errors, []);
    results.push({ width, locale, theme, states: 3, restoreOnlyDeleted: true, overflow: false, errors: 0 });
    await context.close();
  }
  writeFileSync(`${output}/report.json`, JSON.stringify({ environment: "Local development-only synthetic errors; no DB or restoration request", results }, null, 2) + "\n");
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
