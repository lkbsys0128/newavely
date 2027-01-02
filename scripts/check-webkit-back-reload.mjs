import { checkHomeCalendarLayout } from "./check-home-calendar-layout.mjs";
import { checkPageReturn } from "./check-page-return.mjs";
import { checkRecordsReturn } from "./check-records-return.mjs";
import { checkMobileHelp } from "./check-mobile-help.mjs";
import { checkMobilePngProof } from "./check-mobile-png-proof.mjs";
import { checkMobilePngUpload } from "./check-mobile-png-upload.mjs";
import assert from "node:assert/strict";
import { webkit } from "playwright-core";
import { base, withRoutingServer } from "./routing-server.mjs";

async function backAndReload(page, ready, expected) {
  const documents = [];
  const track = request => {
    if (request.isNavigationRequest() && request.frame() === page.mainFrame()) documents.push(request.url());
  };
  page.on("request", track);
  try {
    // Waiting for the old screen to paint before reloading misses the race.
    await Promise.all([
      page.waitForEvent("domcontentloaded"),
      page.evaluate(() => {
        window.addEventListener("popstate", () => location.reload(), { once: true });
        history.back();
      }),
    ]);
    await ready();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.equal(page.url(), expected);
    assert.equal(await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.type), "reload");
    assert.equal(documents.length, 1, "Back and reload must request a single document: " + documents.join(", "));
  } finally {
    page.off("request", track);
  }
}

async function leaveAndReturn(page, ready, path, selector) {
  await page.goto(base + path);
  await ready();
  await page.locator(selector).waitFor();
  await page.locator(".brand-header a.brand").tap();
  await page.locator(".mx-cover-guest #sign-in").waitFor();
  await backAndReload(page, ready, base + path);
  await page.locator(selector).waitFor();
}

async function checkPrayerReturn(page, ready) {
  for (const [width, height] of [[667, 375], [844, 390]]) {
    await page.setViewportSize({ width: height, height: width });
    await page.goto(base + "/prayer#notes");
    await ready();
    await page.locator("dialog.mx-notes[open]").waitFor();
    await page.setViewportSize({ width, height });
    await page.waitForFunction(w => innerWidth === w, width);
    await backAndReload(page, ready, base + "/prayer#prayer-program");
    await page.locator('.mx-reflection-trigger[aria-expanded="false"]').waitFor();
    // A locator tap would scroll a covered control into view and hide the regression.
    const help = page.locator('.prayer-masthead button[aria-controls="page-help"]:enabled');
    await help.waitFor();
    assert.ok(await help.evaluate(button => {
      const r = button.getBoundingClientRect();
      return r.top >= 0 && r.bottom <= innerHeight &&
        [r.top + 3, r.top + r.height / 2, r.bottom - 3].every(y =>
          button.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    }), "Prayer help must clear the app header at width " + width);
  }
}

async function checkTemplateReturn(page, ready) {
  const path = "/design-preview?view=prayer-reader&edit=1&state=edit";
  let reads = 0;
  const intercept = route => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) return route.fallback();
    // Fail the first read at transport level, then allow a manual retry.
    return ++reads === 1 ? route.abort("failed") : route.fallback();
  };
  await page.route(base + path, intercept);
  try {
    await leaveAndReturn(page, ready, path, ".prayer-save-bar");
    assert.equal(reads, 0, "Closed templates must not start server actions during navigation");
    const templates = page.locator(".prayer-template-controls");
    const toggle = templates.locator("summary").first();
    await toggle.tap();
    await templates.getByRole("status").filter({ hasText: "연결을 확인한 뒤 다시 시도해주세요" }).waitFor();
    const refresh = templates.getByRole("button", { name: "템플릿 목록 새로고침" });
    assert.ok(await refresh.isEnabled());
    await refresh.tap();
    await templates.locator("select:enabled").waitFor();
    assert.equal(reads, 2);
    await toggle.tap();
    await toggle.tap();
    await templates.locator("select:enabled").waitFor();
    assert.equal(reads, 2);
    assert.ok(await page.locator('.prayer-save-bar button[type="submit"]').isEnabled());
  } finally {
    await page.unroute(base + path, intercept);
  }
}

await withRoutingServer(async () => {
  const browser = await webkit.launch();
  try {
    await checkMobilePngUpload(browser);
    await checkMobilePngProof(browser);
    await checkMobileHelp(browser);
    await checkHomeCalendarLayout(browser);
    await checkRecordsReturn(browser);
    await checkPageReturn(browser);
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      locale: "ko-KR", serviceWorkers: "block",
    });
    context.setDefaultTimeout(15000);
    context.setDefaultNavigationTimeout(45000);
    const errors = [];
    context.on("page", tab => {
      tab.on("crash", () => errors.push("WebKit page crashed"));
      tab.on("pageerror", error => errors.push(error.message));
    });
    await context.addCookies([{ url: base, name: "newavely-locale", value: "ko" }]);
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    // Exercise the iOS standalone path. Wait for the app's install tracker on each fresh document.
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
      localStorage.removeItem("newavely:pwa-installed");
    });
    const page = await context.newPage();
    const readyFor = tab => () => tab.waitForFunction(() => localStorage.getItem("newavely:pwa-installed") === "1");
    const ready = readyFor(page);
    const board = page.locator('[data-team="service"]');
    const link = name => board.getByRole("link", { name, exact: true });
    const date = day => board.locator(`[data-help-row] time[datetime="${day}"]`);
    const selected = "2026-12-20";
    const current = "2026-12-27";
    await page.goto(base + "/worship/preview?team=service&view=team&date=" + current);
    await ready();
    await link("지난 주일").tap();
    await date(selected).waitFor();
    const selectedUrl = page.url();
    assert.equal(new URL(selectedUrl).searchParams.get("date"), selected);
    await link("예배 큐시트").tap();
    await page.locator('li[id^="worship-"]').first().waitFor();
    assert.equal(new URL(page.url()).searchParams.get("date"), selected);

    await backAndReload(page, ready, selectedUrl);
    await date(selected).waitFor();
    const [zip] = await Promise.all([
      page.waitForEvent("download"),
      page.locator("#worship-song-files").getByRole("button", { name: "전체 다운로드 (ZIP)" }).tap(),
    ]);
    assert.equal(await zip.failure(), null);
    assert.equal(zip.suggestedFilename().normalize("NFC"), `${selected}_찬양가사.zip`);
    await link("다음 주일").tap();
    await date(current).waitFor();
    assert.equal(new URL(page.url()).searchParams.get("date"), current);
    await leaveAndReturn(page, ready, "/design-preview?view=member-home", 'button[aria-controls="home-options"]');
    page.on("request", request => {
      if (request.isNavigationRequest() && request.frame() === page.mainFrame()) errors.push("Unexpected home navigation");
    });
    await page.locator('button[aria-controls="home-options"]').tap();
    await page.locator('button[aria-controls="home-options"][aria-expanded="true"]').waitFor();
    // Keep the restored home document alive instead of racing WebKit's reload with another goto.
    const homeDocument = await page.evaluate(() => performance.timeOrigin);
    const prayer = await context.newPage();
    await checkTemplateReturn(prayer, readyFor(prayer));
    await checkPrayerReturn(prayer, readyFor(prayer));
    assert.equal(await page.evaluate(() => performance.timeOrigin), homeDocument, "Home reloaded unexpectedly");
    assert.equal(await page.locator('button[aria-controls="home-options"]').getAttribute("aria-expanded"), "true");
    assert.deepEqual(errors, []);
    console.log(`WebKit ${browser.version()} passed Back → reload, home, prayer templates, landscape help, Sunday selection and lyrics ZIP`);
  } finally {
    await browser.close();
  }
});
