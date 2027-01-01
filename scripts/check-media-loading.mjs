import assert from "node:assert/strict";
import { base } from "./routing-server.mjs";

export async function checkMediaLoading(page, mobile) {
  const photo = "https://example.org/poster.jpg";
  const score = "https://example.org/score.png";
  const file = { path: "public/guide/bulletin-ko.webp", contentType: "image/webp" };
  const detail = page.locator("dialog[open] [data-media]");
  const cards = page.locator('.web-bulletin-section article button[aria-haspopup="dialog"]:visible');
  const state = value => detail.and(page.locator('[data-media="' + value + '"]')).waitFor();
  const respond = route => route.fulfill(file);
  let resume;
  const blocked = new Promise(resolve => { resume = resolve; });
  const hold = async route => { await blocked; await respond(route); };
  await page.route(photo, respond);
  await page.route(score, hold);
  try {
    if (!mobile) await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto(base + "/bulletin#news");
    await cards.first().locator("img[data-loaded]").waitFor();
    await cards.nth(1).scrollIntoViewIfNeeded();
    await cards.nth(1).locator('[data-media="ready"]').waitFor();
    // Pause the actual rendering dependencies, not a sleep that races the cache.
    await page.evaluate(() => {
      const fonts = document.fonts.load.bind(document.fonts);
      const decode = HTMLImageElement.prototype.decode;
      const gate = new Promise(resolve => { window.resumeMedia = resolve; });
      document.fonts.load = async (...args) => { await gate; return fonts(...args); };
      HTMLImageElement.prototype.decode = async function () { await gate; return decode.call(this); };
    });
    await cards.first().click();
    await state("pending");
    const preview = detail.locator("canvas:not([hidden])").first();
    assert.ok(await preview.evaluate(c => c.getContext("2d").getImageData(1, 1, 1, 1).data[3] > 0), "Missing card preview");
    await page.keyboard.press("ArrowRight");
    await state("pending");
    await detail.locator("img").waitFor({ state: "attached" });
    assert.equal(await detail.locator("img").getAttribute("loading"), "eager");
    assert.equal(await detail.locator("img").getAttribute("referrerpolicy"), "no-referrer");
    assert.equal(await preview.evaluate(c => getComputedStyle(c).opacity), "1");
    const box = await detail.boundingBox();
    await page.evaluate(() => window.resumeMedia());
    await state("ready");
    const image = detail.locator("img");
    const motion = await image.evaluate(img => {
      const style = getComputedStyle(img);
      return [style.transitionProperty, style.transitionDuration];
    });
    if (mobile) assert.equal(motion[0], "none");
    else assert.deepEqual(motion, ["opacity", "0.2s"]);
    await page.waitForFunction(() => {
      const frame = document.querySelector('dialog[open] [data-media="ready"]');
      return frame && getComputedStyle(frame.querySelector("img")).opacity === "1" &&
        getComputedStyle(frame.querySelector("canvas")).opacity === "0";
    });
    assert.equal(await preview.evaluate(c => getComputedStyle(c).opacity), "0");
    assert.ok(Math.abs((await detail.boundingBox()).height - box.height) <= 1, "Photo changed size");
    await page.keyboard.press("ArrowLeft");
    await page.waitForFunction(() => {
      const poster = document.querySelector('dialog[open] [data-media="ready"] canvas[width="1920"]');
      return poster && getComputedStyle(poster).opacity === "1";
    });
    await page.keyboard.press("Escape");
    await detail.waitFor({ state: "hidden" });

    if (mobile) {
      await page.goto(base + "/design-preview?view=prayer-reader");
      const open = page.locator(".prayer-source-link[aria-haspopup=dialog]").first();
      await page.route(score, route => route.abort(), { times: 1 });
      await open.click();
      await state("failed");
      await detail.getByRole("alert").waitFor();
      await page.keyboard.press("Escape");
      await detail.waitFor({ state: "hidden" });
      await open.click();
      await state("pending");
      assert.equal(await detail.evaluate(el => getComputedStyle(el.parentElement).backgroundColor), "rgb(20, 22, 26)");
      const stage = page.locator(".prayer-score-dialog[open] .prayer-score-stage");
      const before = await stage.boundingBox();
      resume();
      await state("ready");
      assert.deepEqual(await stage.boundingBox(), before);
      await page.keyboard.press("Escape");
    }
    console.log("Media loading passed", mobile ? "mobile" : "desktop");
  } finally {
    if (!mobile) await page.emulateMedia({ reducedMotion: "reduce" });
    resume();
    await page.unroute(score, hold);
    await page.unroute(photo, respond);
  }
}
