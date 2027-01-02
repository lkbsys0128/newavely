import assert from "node:assert/strict";
import { randomFillSync } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, deflateSync } from "node:zlib";
import { base } from "./routing-server.mjs";
import { mobileViewports } from "./mobile-viewports.mjs";
import { rendererRss } from "./check-mobile-png-proof.mjs";

const mib = bytes => (bytes / 1048576).toFixed(1) + " MiB";

function chunk(type, data) {
  const result = Buffer.allocUnsafe(data.length + 12);
  result.writeUInt32BE(data.length);
  result.write(type, 4, 4, "ascii");
  data.copy(result, 8);
  result.writeUInt32BE(crc32(result.subarray(4, 8 + data.length)), 8 + data.length);
  return result;
}

// Generate an actual 2880×2880 PNG (the exact pixel limit), OUTSIDE the
// browser. A noisy patch makes the compressed file much larger than 8 MiB.
export function maxPixelFixture() {
  const side = 2880, pitch = 1 + side * 3;
  const raw = Buffer.alloc(pitch * side);
  for (let y = 0; y < side; y++) {
    const first = y * pitch + 1;
    raw.fill(Buffer.from([245, 240, 228]), first, first + side * 3);
    randomFillSync(raw, first, 1050 * 3);
    if (y >= 1100 && y < 1750) raw.fill(Buffer.from([191, 50, 50]), first + 1250 * 3, first + 1650 * 3);
  }
  const header = Buffer.alloc(13);
  header.writeUInt32BE(side, 0);
  header.writeUInt32BE(side, 4);
  header[8] = 8; header[9] = 2; // RGB, 8 bits/channel
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", header), chunk("IDAT", deflateSync(raw, {level: 1})), chunk("IEND", Buffer.alloc(0))]);
}

export async function checkMobilePngUpload(browser) {
  const engine = browser.browserType().name();
  const folder = await mkdtemp(join(tmpdir(), "newavely-png-upload-"));
  let context, browserSession, pageSession;
  try {
    const file = maxPixelFixture();
    assert.ok(file.length > 8 * 1048576 && file.length <= 10 * 1048576, "Fixture must exercise the new input cap");
    const path = join(folder, "max-pixels.png");
    await writeFile(path, file);
    context = await browser.newContext({
      viewport: mobileViewports.standard, deviceScaleFactor: 3,
      isMobile: true, hasTouch: true, locale: "ko-KR", serviceWorkers: "block",
    });
    await context.addCookies([{ url: base, name: "newavely-locale", value: "ko" }]);
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    page.on("crash", () => errors.push("PNG upload page crashed"));
    const response = await page.goto(base + "/worship/preview/announcements?view=studio", {waitUntil: "networkidle"});
    assert.equal(response.status(), 200);
    await page.getByRole("group", {name: "편집 도구"}).getByRole("button", {name: "미리캔버스", exact: true}).tap();
    const input = page.getByLabel("완성 PNG 올리기");
    await input.waitFor();
    await page.locator('#approved-slides [data-media="ready"] canvas').waitFor();
    if (engine === "chromium") {
      browserSession = await browser.newBrowserCDPSession();
      pageSession = await context.newCDPSession(page);
      await pageSession.send("Emulation.setCPUThrottlingRate", {rate: 4});
      await pageSession.send("Performance.enable");
    }
    const heap = async () => {
      if (!pageSession) return null;
      const {metrics} = await pageSession.send("Performance.getMetrics");
      return metrics.find(metric => metric.name === "JSHeapUsedSize")?.value ?? null;
    };
    const remove = page.getByRole("button", {name: "PNG 제거하고 편집본 복원"});
    for (let attempt = 1; attempt <= 2; attempt++) {
      const startRss = await rendererRss(browserSession), startHeap = await heap();
      let peakRss = startRss, peakHeap = startHeap, sampling = true;
      const sampler = (async () => {
        while (sampling && browserSession) {
          const rss = await rendererRss(browserSession), js = await heap();
          if (rss !== null) peakRss = Math.max(peakRss ?? 0, rss);
          if (js !== null) peakHeap = Math.max(peakHeap ?? 0, js);
          await new Promise(resolve => setTimeout(resolve, 50));
        }
      })();
      const start = performance.now();
      try {
        await input.setInputFiles(path);
        await page.getByText("1920 × 1080 PNG를 넣었습니다. 일정과 QR을 직접 확인해 주세요.", {exact:true}).waitFor({timeout:30000});
        await page.waitForFunction(() => {
          const canvas = document.querySelector('#approved-slides canvas[aria-label$=" · PNG"]');
          if (!(canvas instanceof HTMLCanvasElement) || canvas.width !== 1920 || canvas.height !== 1080) return false;
          const ctx = canvas.getContext("2d");
          const rgb = (x, y) => Array.from(ctx.getImageData(x, y, 1, 1).data).slice(0, 3).join(",");
          return rgb(0,540)==="0,0,0" && rgb(1919,540)==="0,0,0" &&
            rgb(960,540)==="191,50,50" && rgb(1250,540)==="245,240,228";
        }, null, {timeout:15000});
        console.log("Mobile studio actual PNG upload (" + engine + ") #" + attempt +
          ": " + mib(file.length) + " 2880x2880 -> 1920x1080, matched color and black bars, " +
          Math.round(performance.now() - start) + " ms");
        assert.deepEqual(errors, []);
      } finally {
        sampling = false;
        await sampler;
      }
      const uploadedRss = await rendererRss(browserSession), uploadedHeap = await heap();
      await remove.tap();
      await remove.waitFor({state:"hidden"});
      await page.locator('#approved-slides [data-media="ready"] canvas:not([aria-label$=" · PNG"])').waitFor();
      const removedRss = await rendererRss(browserSession), removedHeap = await heap();
      if ([startRss, peakRss, uploadedRss, removedRss].every(value => value !== null))
        console.log("Studio renderer RSS before -> sampled peak -> uploaded -> removed: " +
          [startRss,Math.max(peakRss,uploadedRss),uploadedRss,removedRss].map(mib).join(" -> "));
      if ([startHeap, peakHeap, uploadedHeap, removedHeap].every(value => value !== null))
        console.log("Studio JS heap before -> sampled peak -> uploaded -> removed: " +
          [startHeap,Math.max(peakHeap,uploadedHeap),uploadedHeap,removedHeap].map(mib).join(" -> "));
    }
    // Verify both new limits through the actual file input after memory sampling.
    const oversizedFile = join(folder, "oversized.png");
    await writeFile(oversizedFile, Buffer.concat([file, Buffer.alloc(10 * 1048576 + 1 - file.length)]));
    await input.setInputFiles(oversizedFile);
    await page.getByText("PNG 파일이 10 MiB를 초과해요. 파일 용량을 줄여 주세요.", {exact:true}).waitFor();
    assert.equal(await remove.count(), 0);
    const oversizedHeader = Buffer.from(file.subarray(0, 33));
    oversizedHeader.writeUInt32BE(2881,16); // Header exceeds 8,294,400 pixels, must reject before decode.
    const oversizedImage = join(folder, "too-many-pixels.png");
    await writeFile(oversizedImage, oversizedHeader);
    await input.setInputFiles(oversizedImage);
    await page.getByText("해상도가 너무 높아요. 총 8,294,400픽셀(4K 수준) 이하로 줄여 주세요.", {exact:true}).waitFor();
    assert.equal(await remove.count(), 0);
    console.log("Mobile studio PNG upload (" + engine + "): 10 MiB and 8,294,400 pixel preflight limits passed");
    assert.deepEqual(errors, []);
  } finally {
    await pageSession?.detach();
    await browserSession?.detach();
    await context?.close();
    await rm(folder, {recursive:true, force:true});
  }
}
