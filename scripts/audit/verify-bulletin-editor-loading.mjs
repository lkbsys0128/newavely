import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const baseline = process.env.BASELINE_URL || "http://127.0.0.1:3170";
const candidate = process.env.CANDIDATE_URL || "http://127.0.0.1:3171";
const ui = process.env.UI_URL || "http://127.0.0.1:3172";
for (const value of [baseline, candidate, ui]) {
  assert.equal(new URL(value).hostname, "127.0.0.1", "Only credential-free localhost builds are allowed");
}
const output = "output/bulletin-editor-loading";
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const marker = "성경 말씀 · 링크 · 이미지";
const report = { environment: "Production-build bundle comparison; development-only UI fixture; no Supabase credentials; browser cache disabled by request routing", requests: {}, flows: [] };

async function setup(url, width = 390, locale = "ko", theme = "light", holdEditor = false) {
  const context = await browser.newContext({ viewport: { width, height: width < 600 ? 844 : 900 }, reducedMotion: "reduce" });
  await context.addCookies([{ name: "newavely-locale", value: locale, url }]);
  await context.addInitScript(({ theme }) => {
    localStorage.setItem("newavely-theme", theme);
    localStorage.setItem("newavely-seasonal-personal-v1", "off");
    window.__blobAudit = { created: [], revoked: [] };
    const create = URL.createObjectURL.bind(URL), revoke = URL.revokeObjectURL.bind(URL);
    URL.createObjectURL = blob => { const value = create(blob); window.__blobAudit.created.push(value); return value; };
    URL.revokeObjectURL = value => { window.__blobAudit.revoked.push(value); revoke(value); };
  }, { theme });
  let releaseEditor;
  const editorGate = new Promise(resolve => { releaseEditor = resolve; });
  if (!holdEditor) releaseEditor();
  await context.route("**/*", async route => {
    const request = route.request();
    const target = new URL(request.url());
    if (target.origin !== new URL(url).origin || !["GET", "HEAD"].includes(request.method())) return route.abort();
    if (target.pathname.endsWith(".js") && target.pathname.includes("web-bulletin-editor")) await editorGate;
    return route.continue();
  });
  const page = await context.newPage();
  const scripts = new Map(), pending = [], errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.on("response", response => {
    if (new URL(response.url()).pathname.endsWith(".js")) pending.push(response.body().then(body => scripts.set(new URL(response.url()).pathname, body)));
  });
  const finish = async () => { await page.waitForLoadState("networkidle"); await Promise.all(pending); };
  return { context, page, scripts, finish, errors, releaseEditor };
}

try {
  for (const [name, url] of [["before", baseline], ["after", candidate]]) {
    const fixture = await setup(url);
    await fixture.page.goto(`${url}/bulletin`);
    await fixture.finish();
    const chunks = [...fixture.scripts].map(([path, body]) => ({ path, bytes: body.length, gzipBytes: gzipSync(body).length, editor: body.toString().includes(marker) }));
    report.requests[name] = { count: chunks.length, bytes: chunks.reduce((sum, chunk) => sum + chunk.bytes, 0), gzipBytes: chunks.reduce((sum, chunk) => sum + chunk.gzipBytes, 0), chunks };
    assert.equal(chunks.some(chunk => chunk.editor), name === "before", "Editor code must be absent from the optimized initial bulletin load");
    assert.deepEqual(fixture.errors, []);
    await fixture.context.close();
  }
  for (const width of [320, 390, 1440]) for (const locale of ["ko", "en"]) for (const theme of ["light", "dark"]) {
    const fixture = await setup(ui, width, locale, theme, true);
    const { page } = fixture;
    await page.goto(`${ui}/design-preview?view=web-bulletin&edit=1&state=bilingual`);
    await fixture.finish();
    assert.ok(![...fixture.scripts.values()].some(body => body.toString().includes(marker)));
    await page.getByRole("button", { name: locale === "ko" ? "수정" : "Edit", exact: true }).click();
    await page.getByRole("button", { name: locale === "ko" ? "내용 편집" : "Edit content", exact: true }).click();
    await page.getByRole("status").filter({ hasText: locale === "ko" ? "주보 편집기를 불러오는 중" : "Loading bulletin editor" }).waitFor();
    fixture.releaseEditor();
    const editor = page.locator("section:has(> header h1)");
    await editor.waitFor();
    assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
    assert.equal(await page.locator("a.brand").getAttribute("aria-label"), locale === "en" ? "Go to dashboard" : "대시보드로 이동");
    await fixture.finish();
    assert.ok([...fixture.scripts.values()].some(body => body.toString().includes(marker)));
    const title = page.getByLabel("주보 제목", { exact: true });
    await title.fill("Synthetic editor verification");
    await page.getByRole("button", { name: locale === "ko" ? "미리보기" : "Preview", exact: true }).click();
    await editor.locator("h2").filter({ hasText: "Synthetic editor verification" }).waitFor();
    await page.getByRole("button", { name: locale === "ko" ? "수정" : "Edit", exact: true }).click();
    assert.equal(await title.inputValue(), "Synthetic editor verification");
    await page.screenshot({ path: `${output}/${width}-${locale}-${theme}.png`, fullPage: true });
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), true, "Unexpected horizontal overflow");
    page.on("dialog", dialog => dialog.accept());
    await page.getByRole("button", { name: locale === "ko" ? "닫기" : "Close", exact: true }).click();
    await editor.waitFor({ state: "detached" });
    assert.deepEqual(fixture.errors, []);
    report.flows.push({ width, locale, theme, editorLoadedOnDemand: true, slowChunkLoadingFeedback: true, inputPreserved: true, overflow: false });
    await fixture.context.close();
  }
  const upload = await setup(ui);
  await upload.page.goto(`${ui}/design-preview?view=web-bulletin&edit=1`);
  await upload.page.getByRole("button", { name: "만들기", exact: true }).click();
  await upload.page.getByRole("button", { name: "이미지 주보 올리기", exact: true }).click();
  const input = upload.page.locator('.bulletin-upload input[type="file"]');
  const png = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAusB9Wl6aQAAAABJRU5ErkJggg==", "base64");
  for (const name of ["first.png", "second.png"]) {
    await input.setInputFiles({ name, mimeType: "image/png", buffer: png });
    await upload.page.locator(".bulletin-upload-preview").waitFor();
    assert.equal(await upload.page.locator(".bulletin-upload-preview").evaluate(image => image.complete && image.naturalWidth > 0), true);
  }
  await input.setInputFiles({ name: "invalid.txt", mimeType: "text/plain", buffer: Buffer.from("invalid") });
  await upload.page.locator(".bulletin-upload-preview").waitFor({ state: "detached" });
  await input.setInputFiles({ name: "cancel.png", mimeType: "image/png", buffer: png });
  await upload.page.locator(".bulletin-upload-preview").waitFor();
  await upload.page.getByRole("button", { name: "취소", exact: true }).click();
  await upload.page.waitForFunction(() => window.__blobAudit.created.length === 3 && window.__blobAudit.created.every(url => window.__blobAudit.revoked.includes(url)));
  assert.deepEqual(upload.errors, []);
  report.imagePreview = { replacement: true, invalidFileClearsPreview: true, cancelRevokesUrls: true };
  await upload.context.close();
  writeFileSync(`${output}/report.json`, JSON.stringify(report, null, 2) + "\n");
  console.log(JSON.stringify({ requests: Object.fromEntries(Object.entries(report.requests).map(([key, value]) => [key, { count: value.count, bytes: value.bytes, gzipBytes: value.gzipBytes }])), flows: report.flows.length }));
} finally {
  await browser.close();
}
