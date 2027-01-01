import assert from "node:assert/strict";
import { base } from "./routing-server.mjs";

export async function checkColdPhoto(page, rotate, reachable) {
  const photo = "https://example.org/poster.jpg";
  let release;
  const blocked = new Promise(resolve => { release = resolve; });
  const hold = async route => {
    await blocked;
    await route.fulfill({ path: "public/guide/bulletin-ko.webp", contentType: "image/webp" });
  };
  await page.route(photo, hold);
  try {
    await page.goto(base + "/bulletin#news?day=2026-12-27&id=" + encodeURIComponent("사진"), { waitUntil: "domcontentloaded" });
    const dialog = page.locator("dialog[open]");
    const close = dialog.getByRole("button", { name: "닫기", exact: true });
    const media = dialog.locator("[data-media]");
    const geometry = () => Promise.all([dialog.boundingBox(), close.boundingBox(), media.boundingBox()]);
    await dialog.locator('[data-media="pending"]').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const before = await geometry();
    release();
    await dialog.locator('[data-media="ready"]').waitFor();
    assert.deepEqual(await geometry(), before, "Portrait photo moved the dialog on decode");
    assert.ok(await media.locator("img").evaluate(img =>
      img.naturalHeight > img.naturalWidth && getComputedStyle(img).objectFit === "contain"));
    await media.click();
    // Even reduced motion can apply max-height on the following frame.
    await page.waitForFunction(height => {
      const photo = document.querySelector('dialog[open] [data-zoom="true"] [data-media]');
      return photo && photo.getBoundingClientRect().height >= 2 * height - 1;
    }, before[2].height);
    // Track the point under the viewport center, excluding object-fit padding and the sticky toolbar.
    const portrait = [390, 844, { top: 47, bottom: 34 }];
    const landscape = [844, 390, { left: 47, right: 47, bottom: 21 }];
    const focus = point => media.locator("img").evaluate(async (img, pan) => {
      const dialog = img.closest("dialog");
      const frame = img.closest('[role="group"]');
      const rect = img.getBoundingClientRect();
      const scale = Math.min(rect.width / img.naturalWidth, rect.height / img.naturalHeight);
      const width = img.naturalWidth * scale, height = img.naturalHeight * scale;
      const { left, width: viewport } = frame.getBoundingClientRect();
      const top = dialog.querySelector("button").parentElement.getBoundingClientRect().bottom;
      const x = left + viewport / 2 - (rect.left + rect.width / 2);
      const y = (top + dialog.getBoundingClientRect().bottom) / 2 - (rect.top + rect.height / 2);
      if (pan) {
        frame.scrollLeft += pan.x * width - x;
        dialog.scrollTop += pan.y * height - y;
        await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      }
      return { x: x / width, y: y / height };
    }, point);
    const checkFocus = async expected => {
      const actual = await focus();
      for (const axis of ["x", "y"]) assert.ok(Math.abs(actual[axis] - expected[axis]) < .01,
        `Photo focus moved on ${axis} from ${expected[axis]} to ${actual[axis]}`);
    };
    const center = await focus();
    await rotate(landscape);
    await reachable(close, landscape);
    await checkFocus(center);
    const pan = { x: .24, y: .08 };
    await focus(pan);
    await checkFocus(pan);
    await rotate(portrait);
    await checkFocus(pan);
    await reachable(close, portrait);
    // Near the right edge, portrait cannot center the same point. A round trip must restore it.
    await rotate(landscape);
    const edge = { x: .48, y: 0 };
    await focus(edge);
    await checkFocus(edge);
    await rotate(portrait);
    const frame = dialog.getByRole("group").filter({ has: page.locator('[data-zoom]') });
    assert.ok(await frame.evaluate(el => el.scrollWidth - el.clientWidth - el.scrollLeft <= 1));
    await rotate(landscape);
    await checkFocus(edge);
    await rotate(portrait);
    await dialog.locator('button:not([data-zoom])').first().click();
    await page.waitForFunction(height => {
      const photo = document.querySelector('dialog[open] [data-zoom="false"] [data-media]');
      return photo && Math.abs(photo.getBoundingClientRect().height - height) <= 1;
    }, before[2].height);
    assert.equal(await frame.evaluate(el => el.scrollLeft), 0);
    for (const size of [landscape, [932, 430, { left: 59, right: 59, bottom: 21 }]]) {
      await rotate(size);
      await reachable(close, size);
      await dialog.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await reachable(close, size);
      assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
    }
    await close.click();
    await dialog.waitFor({ state: "hidden" });
  } finally {
    release();
    await page.unroute(photo, hold);
  }
}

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
      await page.goto(base + "/prayer");
      const source = page.locator('.prayer-entry-links a[href="https://ujch.org/Board/Detail/76/157110"]');
      await source.waitFor();
      assert.equal(await source.innerText(), "악보 원문 · 2쪽");
      assert.equal(await source.getAttribute("target"), "_blank");
      assert.equal(await page.locator(".prayer-entry-links button[aria-haspopup=dialog]").count(), 0);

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
