import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { base } from "./routing-server.mjs";
import { mobileViewports } from "./mobile-viewports.mjs";

const mib = bytes => (bytes / 1048576).toFixed(1) + " MiB";

// Real browser engines, mobile viewport and touch, fake data only. Chromium's
// renderer RSS includes the browser's native image buffers and fixture creation;
// it is not the peak memory of a physical handset or just the importer.
export async function rendererRss(session) {
  if (!session) return null;
  const { processInfo } = await session.send("SystemInfo.getProcessInfo");
  const samples = await Promise.all(processInfo.filter(p => p.type === "renderer").map(async p => {
    try {
      const status = await readFile("/proc/" + p.id + "/status", "utf8");
      return Number(status.match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0) * 1024;
    } catch { return 0; }
  }));
  return samples.reduce((a, b) => a + b, 0) || null;
}

export async function checkMobilePngProof(browser) {
  const engine = browser.browserType().name();
  const context = await browser.newContext({
    viewport: mobileViewports.standard, deviceScaleFactor: 3,
    isMobile: true, hasTouch: true, locale: "ko-KR", serviceWorkers: "block",
  });
  const errors = [];
  let browserSession, pageSession;
  try {
    await context.addCookies([{ url: base, name: "newavely-locale", value: "ko" }]);
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    page.on("pageerror", error => errors.push(error.message));
    page.on("crash", () => errors.push("PNG proof page crashed"));
    const response = await page.goto(base + "/worship/preview/announcements?view=png-proof", { waitUntil: "networkidle" });
    assert.equal(response.status(), 200);
    const button = page.getByRole("button", { name: "이미지 검증 실행" });
    await button.waitFor();
    if (engine === "chromium") {
      browserSession = await browser.newBrowserCDPSession();
      pageSession = await context.newCDPSession(page);
      await pageSession.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    }
    const before = await rendererRss(browserSession);
    let peak = before, sampling = true;
    const sampler = (async () => {
      while (sampling) {
        const sample = await rendererRss(browserSession);
        if (sample !== null) peak = Math.max(peak ?? 0, sample);
        await new Promise(resolve => setTimeout(resolve, 50));
      }
    })();
    try {
      await button.tap();
      await page.getByText(/검증 완료 ·\s*3\/3/).waitFor({ timeout: 30000 });
      assert.equal(await page.getByRole("heading", { name: /· 통과$/ }).count(), 3);
      assert.equal(await page.getByText("QR 모듈 1369/1369 · 색상 일치", { exact: true }).count(), 2);
      const result = page.getByRole("img", { name: "자동 최적화된 FHD 합성 슬라이드" });
      await result.waitFor();
      await result.evaluate(img => img.decode());
      assert.deepEqual(await result.evaluate(img => [img.naturalWidth, img.naturalHeight]), [1920, 1080]);
      for (const viewport of Object.values(mobileViewports)) {
        await page.setViewportSize(viewport);
        await page.waitForFunction(width => document.documentElement.clientWidth === width, viewport.width);
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1),
          "PNG proof should fit " + viewport.width + "x" + viewport.height);
      }
      console.log("Mobile PNG proof (" + engine + ", 390x844):\n" + await page.locator("main [role=status]").innerText());
      assert.deepEqual(errors, []);
    } finally {
      sampling = false;
      await sampler;
      const after = await rendererRss(browserSession);
      if (before !== null && peak !== null && after !== null)
        console.log("Chromium renderer RSS (whole proof including fixtures): " + mib(before) + " -> peak " + mib(peak) + " -> " + mib(after));
    }
  } finally {
    await pageSession?.detach();
    await browserSession?.detach();
    await context.close();
  }
}
