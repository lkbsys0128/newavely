import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const production = process.env.BUILD_URL || "http://127.0.0.1:3174";
const development = process.env.UI_URL || "http://127.0.0.1:3175";
for (const url of [production, development]) assert.equal(new URL(url).hostname, "127.0.0.1");
const output = "output/framework-validation";
mkdirSync(output, { recursive: true });
const report = { routes: [], screens: [], boundary: "No database credentials, production data or external AI calls" };
for (const route of ["/", "/bulletin", "/prayer", "/links"]) {
  const response = await fetch(production + route);
  assert.equal(response.status, 200, route);
  assert.match(await response.text(), /Newavely/);
  report.routes.push({ route, status: response.status });
}
const preview = await fetch(production + "/design-preview?view=web-bulletin");
const previewHtml = await preview.text();
assert.ok([200, 404].includes(preview.status));
assert.match(previewHtml, /NEXT_HTTP_ERROR_FALLBACK;404/);
assert.ok(!previewHtml.includes("web-bulletin-document"));
report.routes.push({ route: "production design-preview", status: preview.status, notFoundBoundary: true, fixtureRendered: false });
for (const [path, options, status] of [
  ["/api/prayer-agent/mcp", {}, 405],
  ["/api/prayer-agent/mcp", { method: "POST" }, 404],
  ["/api/bulletin-generation/cancel", { method: "POST", headers: { origin: "https://invalid.example" }, body: "{}" }, 403],
]) {
  const response = await fetch(production + path, options);
  assert.equal(response.status, status, path);
  report.routes.push({ route: path, status });
}
const optimized = await fetch(production + "/_next/image?url=%2Fnewave-icon.png&w=256&q=75");
assert.equal(optimized.status, 200);
assert.match(optimized.headers.get("content-type"), /^image\//);
assert.ok((await optimized.arrayBuffer()).byteLength > 100);
report.routes.push({ route: "local image optimization", status: 200 });
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
try {
  const restricted = await browser.newPage();
  await restricted.route("**/*", route => new URL(route.request().url()).origin === production && ["GET", "HEAD"].includes(route.request().method()) ? route.continue() : route.abort());
  await restricted.goto(production + "/design-preview?view=web-bulletin");
  await restricted.getByRole("heading", { name: "404", exact: true }).waitFor();
  assert.equal(await restricted.locator(".web-bulletin-document").count(), 0);
  await restricted.close();
  for (const width of [320, 390, 1440]) for (const locale of ["ko", "en"]) for (const theme of ["light", "dark"]) {
    const context = await browser.newContext({ viewport: { width, height: 844 }, reducedMotion: "reduce" });
    await context.addCookies([{ name: "newavely-locale", value: locale, url: development }]);
    await context.addInitScript(theme => {
      localStorage.setItem("newavely-theme", theme);
      localStorage.setItem("newavely-seasonal-personal-v1", "off");
    }, theme);
    await context.route("**/*", route => new URL(route.request().url()).origin === development && ["GET", "HEAD"].includes(route.request().method()) ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = []; page.on("pageerror", error => errors.push(error.message));
    await page.goto(`${development}/design-preview?view=web-bulletin&edit=1&state=bilingual`);
    await page.getByRole("button", { name: locale === "ko" ? "수정" : "Edit", exact: true }).click();
    await page.getByRole("button", { name: locale === "ko" ? "내용 편집" : "Edit content", exact: true }).click();
    const editor = page.locator("section:has(> header h1)");
    await editor.waitFor();
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    assert.equal(await page.locator("a.brand").getAttribute("aria-label"), locale === "en" ? "Go to dashboard" : "대시보드로 이동");
    const title = page.getByLabel("주보 제목", { exact: true });
    await title.fill("Synthetic framework verification");
    await page.getByRole("button", { name: locale === "ko" ? "미리보기" : "Preview", exact: true }).click();
    await editor.locator("h2").filter({ hasText: "Synthetic framework verification" }).waitFor();
    await page.getByRole("button", { name: locale === "ko" ? "수정" : "Edit", exact: true }).click();
    assert.equal(await title.inputValue(), "Synthetic framework verification");
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
    await page.screenshot({ path: `${output}/${width}-${locale}-${theme}.png`, fullPage: true, caret: "initial" });
    assert.deepEqual(errors, []);
    report.screens.push({ width, locale, theme, retainedInput: true, overflow: false, pageErrors: 0 });
    await context.close();
  }
  writeFileSync(`${output}/report.json`, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ routes: report.routes, screens: report.screens.length }));
} finally { await browser.close(); }
