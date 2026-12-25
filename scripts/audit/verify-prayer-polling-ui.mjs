import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const url = process.env.UI_URL || "http://127.0.0.1:3173";
assert.equal(new URL(url).hostname, "127.0.0.1", "Only local synthetic fixtures are allowed");
const output = "output/prayer-polling";
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const results = [];
try {
  for (const width of [320, 390, 1440]) for (const theme of ["light", "dark"]) for (const locale of ["ko", "en"]) {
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
    await page.goto(`${url}/design-preview?view=prayer-generation&state=running`);
    await page.getByRole("button", { name: "생성 취소", exact: true }).waitFor();
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    assert.equal(await page.locator("a.brand").getAttribute("aria-label"), locale === "en" ? "Go to dashboard" : "대시보드로 이동");
    await page.screenshot({ path: `${output}/${width}-${theme}-${locale}-running.png`, fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.getByRole("button", { name: "생성 취소", exact: true }).click();
    await page.getByText("생성 요청을 취소했습니다.", { exact: true }).waitFor();
    await page.getByRole("button", { name: "내용 수정해 다시 요청", exact: true }).click();
    const song = page.getByPlaceholder("예: 목마른 사슴", { exact: true });
    assert.equal(await song.inputValue(), "목마른 사슴");
    await song.fill("Synthetic song");
    assert.equal(await song.inputValue(), "Synthetic song");
    await page.goto(`${url}/design-preview?view=prayer-generation&state=completed`);
    await page.locator(".prayer-generation-history summary").click();
    await page.locator(".prayer-generation-history button").filter({ hasText: "저장 완료" }).click();
    await page.locator(".prayer-generation-badge").filter({ hasText: "저장 완료" }).waitFor();
    assert.equal(await page.getByRole("button", { name: "생성 취소", exact: true }).count(), 0);
    assert.deepEqual(errors, []);
    results.push({ width, theme, locale, cancel: true, retainedInput: true, terminalState: true, overflow: false, errors: 0 });
    await context.close();
  }
  writeFileSync(`${output}/report.json`, JSON.stringify({ environment: "Local development-only synthetic actions; no AI or DB calls", results }, null, 2) + "\n");
  console.log(JSON.stringify(results));
} finally {
  await browser.close();
}
