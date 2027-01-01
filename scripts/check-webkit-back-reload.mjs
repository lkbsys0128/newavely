import assert from "node:assert/strict";
import { webkit } from "playwright-core";
import { base, withRoutingServer } from "./routing-server.mjs";

await withRoutingServer(async () => {
  const browser = await webkit.launch();
  try {
    const page = await browser.newPage({
      viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true,
      locale: "ko-KR", serviceWorkers: "block",
    });
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(45000);
    const errors = [];
    page.on("crash", () => errors.push("WebKit page crashed"));
    page.on("pageerror", error => errors.push(error.message));
    await page.context().addCookies([{ url: base, name: "newavely-locale", value: "ko" }]);
    await page.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    // Exercise the iOS standalone path. Wait for the app's install tracker on each fresh document.
    await page.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
      localStorage.removeItem("newavely:pwa-installed");
    });
    const ready = () => page.waitForFunction(() => localStorage.getItem("newavely:pwa-installed") === "1");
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

    // Reload inside popstate. Waiting for the previous screen first would miss the race.
    await Promise.all([
      page.waitForEvent("domcontentloaded"),
      page.evaluate(() => {
        window.addEventListener("popstate", () => location.reload(), { once: true });
        history.back();
      }),
    ]);
    await ready();
    assert.equal(page.url(), selectedUrl);
    assert.equal(await page.evaluate(() => performance.getEntriesByType("navigation")[0]?.type), "reload");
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
    assert.deepEqual(errors, []);
    console.log(`WebKit ${browser.version()} passed Back → reload, Sunday selection and lyrics ZIP`);
  } finally {
    await browser.close();
  }
});
