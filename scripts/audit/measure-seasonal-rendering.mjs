import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const url = process.env.BUILD_URL || "http://127.0.0.1:3180";
assert.equal(new URL(url).hostname, "127.0.0.1", "Only local builds are allowed");
const output = process.env.OUTPUT_DIR || "output/seasonal-rendering";
mkdirSync(output, { recursive: true });
const browser = await chromium.launch({ headless: true, ...(process.env.BROWSER_EXECUTABLE ? { executablePath: process.env.BROWSER_EXECUTABLE } : {}) });
const results = [];
try {
  for (const width of [390, 844, 1440]) for (const season of ["off", "on"]) {
    const context = await browser.newContext({ viewport: { width, height: width === 844 ? 390 : 844 }, reducedMotion: "no-preference" });
    await context.route("**/*", route => new URL(route.request().url()).origin === new URL(url).origin ? route.continue() : route.abort());
    await context.addInitScript(season => {
      localStorage.setItem("newavely-theme", "dark");
      localStorage.setItem("newavely-seasonal-personal-v1", season);
    }, season);
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", error => errors.push(error.message));
    const cdp = await context.newCDPSession(page);
    await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    await cdp.send("Performance.enable");
    await page.goto(url, { waitUntil: "networkidle" });
    await page.waitForFunction(season => document.documentElement.dataset.season === (season === "on" ? "christmas" : "none"), season);
    if (season === "on") await page.locator(".christmas-snow").waitFor();
    const before = (await cdp.send("Performance.getMetrics")).metrics;
    const frames = await page.evaluate(() => new Promise(resolve => {
      const gaps = []; let first, previous;
      function frame(time) {
        first ??= time;
        if (previous !== undefined) gaps.push(time - previous);
        previous = time;
        if (time - first < 2000) requestAnimationFrame(frame);
        else resolve(gaps);
      }
      requestAnimationFrame(frame);
    }));
    const after = (await cdp.send("Performance.getMetrics")).metrics;
    const metric = (values, name) => values.find(item => item.name === name)?.value ?? 0;
    const delta = name => Math.round((metric(after, name) - metric(before, name)) * 1000);
    const state = await page.evaluate(() => ({
      viewport: document.querySelector('meta[name="viewport"]')?.content,
      overflow: document.documentElement.scrollWidth > innerWidth,
      snowCount: [...document.querySelectorAll(".christmas-snow i")].filter(node => getComputedStyle(node).display !== "none").length,
      seasonalBytes: performance.getEntriesByType("resource").filter(entry => entry.name.includes("/seasonal/")).reduce((total, entry) => total + entry.decodedBodySize, 0),
      seasonalRequests: performance.getEntriesByType("resource").filter(entry => entry.name.includes("/seasonal/")).length,
      animatedElements: document.getAnimations().length,
    }));
    assert.match(state.viewport, /width=device-width/);
    assert.equal(state.overflow, false);
    if (season === "on") {
      assert.ok(state.snowCount > 0 && state.snowCount <= 24);
      const flakes = await page.locator(".christmas-snow i:visible").evaluateAll(nodes => nodes.map(node => {
        const style = getComputedStyle(node);
        return [style.animationDuration, style.animationTimingFunction];
      }));
      assert.equal(flakes.length, state.snowCount);
      for (const [index, [duration, easing]] of flakes.entries()) {
        const seconds = 20 + index % 15;
        assert.equal(duration, seconds + "s");
        assert.equal(easing, "steps(" + seconds * 30 + ")");
      }
      const crossing = await page.locator(".christmas-ferry").evaluate(ferry => {
        const trip = ferry.getAnimations().find(animation => animation.animationName === "harbor-crossing");
        const harbor = ferry.parentElement.getBoundingClientRect();
        // Sample the second cycle: the first starts mid-crossing with a negative delay.
        const start = trip.effect.getTiming().delay + 24000;
        const positions = [0, 6000, 12000, 18000, 24000].map(time => {
          trip.currentTime = start + time;
          const bounds = ferry.getBoundingClientRect();
          return { x: Math.round(bounds.x), inside: bounds.left >= harbor.left && bounds.right <= harbor.right };
        });
        return positions;
      });
      assert.ok(crossing.every(point => point.inside));
      const [left, center, right, back, end] = crossing.map(point => point.x);
      assert.ok(left < center && center < right);
      assert.equal(back, center);
      assert.equal(end, left);
      await page.emulateMedia({ reducedMotion: "reduce" });
      assert.equal(await page.locator(".christmas-snow").evaluate(node => getComputedStyle(node).display), "none");
      assert.equal(await page.locator(".christmas-foreground").evaluate(node => node.getAnimations({ subtree: true }).length), 0);
      await page.emulateMedia({ reducedMotion: "no-preference" });
      await page.evaluate(() => {
        Object.defineProperty(document, "hidden", { configurable: true, value: true });
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await page.waitForFunction(() => document.querySelector('.christmas-snow[data-paused="true"]'));
      assert.equal(await page.locator(".christmas-snow i").first().evaluate(node => getComputedStyle(node).animationPlayState), "paused");
      assert.ok(await page.locator(".christmas-foreground").evaluate(node =>
        node.getAnimations({ subtree: true }).every(animation => animation.playState === "paused")));
      await page.evaluate(() => {
        delete document.hidden;
        document.dispatchEvent(new Event("visibilitychange"));
      });
    } else {
      assert.equal(state.snowCount, 0);
      if (process.env.EXPECT_NO_OFF_ASSETS === "true") assert.equal(state.seasonalRequests, 0);
    }
    assert.deepEqual(errors, []);
    const sorted = frames.toSorted((a, b) => a - b);
    results.push({ width, height: width === 844 ? 390 : 844, season, ...state,
      frameSamples: frames.length, medianFrameMs: Number(sorted[Math.floor(sorted.length / 2)].toFixed(2)),
      framesOver34ms: frames.filter(value => value > 34).length,
      taskMs: delta("TaskDuration"), scriptMs: delta("ScriptDuration"), layoutMs: delta("LayoutDuration"),
      reducedMotionAndPauseChecked: season === "on", errors: 0 });
    await page.screenshot({ path: `${output}/${width}-${season}.png`, fullPage: true });
    for (const next of ["on", "off"]) {
      await page.evaluate(next => {
        localStorage.setItem("newavely-seasonal-personal-v1", next);
        window.dispatchEvent(new StorageEvent("storage", { key: "newavely-seasonal-personal-v1", newValue: next }));
      }, next);
      await page.waitForFunction(next => document.documentElement.dataset.season === (next === "on" ? "christmas" : "none"), next);
      if (next === "on") await page.locator(".christmas-snow").waitFor();
      else assert.equal(await page.locator(".christmas-snow").count(), 0);
    }
    await context.close();
  }
  writeFileSync(`${output}/report.json`, JSON.stringify({
    environment: "Local production build; headless desktop Chrome with 4x CPU throttling; isolated profiles and blocked external requests",
    limitations: "One two-second steady-state sample per case, not real-device battery/GPU cost, field Web Vitals, or production latency. Hidden-state behavior uses a synthetic visibility event.",
    results,
  }, null, 2) + "\n");
  console.log(JSON.stringify(results, null, 2));
} finally { await browser.close(); }
