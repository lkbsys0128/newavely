import assert from "node:assert/strict";
import { applyLegacyLayout } from "./check-planner-layout.mjs";
import { base } from "./routing-server.mjs";

async function checkAnnouncementDialog(page, open) {
  const photo = "https://example.org/poster.jpg";
  const respond = route => route.fulfill({ path: "public/guide/bulletin-ko.webp", contentType: "image/webp" });
  const dialog = page.locator("dialog[open]");
  const close = dialog.getByRole("button", { name: "닫기", exact: true });
  const zoom = dialog.getByRole("button", { name: /^(확대|축소)$/ }).first();
  const previous = dialog.getByRole("button", { name: "이전 광고" });
  const original = page.viewportSize();
  // Playwright's locator.tap() can scroll an off-screen control into view.
  async function target(control) {
    const point = await control.evaluate(el => {
      const r = el.getBoundingClientRect();
      const x = r.left + r.width / 2;
      const visible = r.width >= 40 && r.height >= 40 && r.left >= 0 && r.right <= innerWidth + 1 &&
        r.top >= 0 && r.bottom <= innerHeight + 1 &&
        [r.top + 3, r.top + r.height / 2, r.bottom - 3].every(y => el.contains(document.elementFromPoint(x, y)));
      return visible && { x, y: r.top + r.height / 2 };
    });
    assert.ok(point, `${control} unreachable in legacy layout at ${page.viewportSize().width}px`);
    return point;
  }
  async function tap(control) {
    const { x, y } = await target(control);
    await page.touchscreen.tap(x, y);
  }
  async function resize(width, height) {
    await page.setViewportSize({ width, height });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await target(close);
    await target(zoom);
    const picture = dialog.locator("[data-zoom]");
    assert.ok(await picture.evaluate(el => {
      const frame = el.querySelector("[data-media]");
      return frame && Math.abs(frame.clientWidth - el.clientWidth) <= 1;
    }), "Rotating must not collapse the announcement image to one side");
  }
  await page.route(photo, respond);
  try {
    await open("/bulletin#news?day=2026-12-27&id=" + encodeURIComponent("사진"), 'dialog[open] [data-media="ready"]');
    await resize(320, 514);
    await tap(zoom);
    await dialog.locator('[data-zoom="true"]').waitFor();
    for (const [width, height] of [[393, 751], [782, 363], [320, 514], [782, 307]]) {
      await resize(width, height);
      await dialog.evaluate(el => { el.scrollTop = el.scrollHeight; });
      await target(close);
      await target(previous);
      assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth + 1 && el.scrollTop > 0));
    }
    // Switch from a portrait upload to a generated announcement in the same dialog.
    await tap(previous);
    await dialog.locator('[data-media="ready"] canvas[width="1920"]').waitFor();
    await resize(393, 751);
    await tap(zoom);
    await dialog.locator('[data-zoom="true"]').waitFor();
    const frame = dialog.getByRole("group").filter({ has: page.locator('[data-zoom="true"]') });
    await frame.evaluate(el => {
      el.scrollLeft = el.clientWidth * .75;
      return new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    for (const size of [[782, 363], [393, 751]]) {
      await resize(...size);
      assert.ok(await frame.evaluate(el => Math.abs(el.scrollLeft - el.clientWidth * .75) <= 2),
        "Generated announcement lost its panned position on rotation");
    }
    await tap(close);
    await dialog.waitFor({ state: "hidden" });
  } finally {
    await page.unroute(photo, respond);
    await page.setViewportSize(original);
  }
}

async function checkSundayDownloads(page) {
  const service = page.locator('[data-team="service"]');
  const files = page.locator("#worship-song-files");
  async function downloadFor(day) {
    const heading = service.locator(`[data-help-row] time[datetime="${day}"]`);
    await heading.waitFor();
    assert.equal(new URL(page.url()).searchParams.get("date"), day);
    const details = files.locator("details");
    const summary = details.locator("summary");
    assert.equal(await details.getAttribute("open"), null);
    assert.equal(await files.getByRole("button", { name: /가사 TXT$/ }).count(), 0);
    assert.ok(await files.getByRole("button", { name: "전체 다운로드 (ZIP)" }).isVisible());
    const [zip] = await Promise.all([
      page.waitForEvent("download"),
      files.getByRole("button", { name: "전체 다운로드 (ZIP)" }).tap(),
    ]);
    assert.equal(zip.suggestedFilename().normalize("NFC"), `${day}_찬양가사.zip`);
    assert.equal(await zip.failure(), null);
    await summary.tap();
    assert.notEqual(await details.getAttribute("open"), null);
    assert.equal(await files.getByRole("button", { name: /가사 TXT$/ }).count(), 4);
    await summary.tap();
    assert.equal(await details.getAttribute("open"), null);
  }

  // Follow hydrated links. The server-rendered href can still be correct on old Chrome.
  await downloadFor("2026-12-27");
  await service.getByRole("link", { name: "지난 주일", exact: true }).tap();
  await downloadFor("2026-12-20");
  await service.getByRole("link", { name: "예배 큐시트", exact: true }).tap();
  await page.locator('li[id^="worship-"]').first().waitFor();
  assert.equal(new URL(page.url()).searchParams.get("date"), "2026-12-20");
  await page.locator('[data-help-row] time[datetime="2026-12-20"]').waitFor();
  await page.getByRole("link", { name: "다음 주일", exact: true }).tap();
  await page.locator('[data-help-row] time[datetime="2026-12-27"]').waitFor();
  assert.equal(new URL(page.url()).searchParams.get("date"), "2026-12-27");
}

export async function checkLegacyPwa(browser, origin = base) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 570 }, isMobile: true, hasTouch: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    context.setDefaultTimeout(10000);
    context.setDefaultNavigationTimeout(45000);
    await context.addCookies([{ url: origin, name: "newavely-locale", value: "ko" }]);
    await context.route("**/*", route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await context.addInitScript(() => {
      delete Crypto.prototype.randomUUID;
      delete window.structuredClone;
      delete AbortSignal.timeout;
      delete AbortSignal.prototype.throwIfAborted;
      delete URLSearchParams.prototype.size;
    });
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    const button = name => page.getByRole("button", { name, exact: true }).first();
    const preview = "/design-preview?view=";
    const sizes = [[320, 570], [393, 751], [600, 290], [782, 363]];
    async function open(path, ready) {
      await page.goto(origin + path);
      await page.locator(ready).first().waitFor();
      await applyLegacyLayout(page);
    }
    async function checkWidths(selector, min, maxHeight) {
      for (const [width, height] of sizes) {
        await page.setViewportSize({ width, height });
        // Hydration can replace the visible SSR rows while the viewport is resizing.
        // Wait for every target to have a layout box, without filtering out hidden rows.
        await page.waitForFunction(query => {
          const targets = Array.from(document.querySelectorAll(query));
          return targets.length > 0 && targets.every(el => el.getClientRects().length > 0);
        }, selector);
        const boxes = await page.locator(selector).evaluateAll(nodes => nodes.map(el => {
          const r = el.getBoundingClientRect();
          return [r.left, r.right, r.width, r.height, el.scrollWidth - el.clientWidth];
        }));
        assert.ok(boxes.length, selector);
        for (const [left, right, w, h, overflow] of boxes) {
          assert.ok(left >= -1 && right <= width + 1 && w >= min - 0.5 && h <= maxHeight && overflow <= 2,
            JSON.stringify({ selector, width, left, right, w, h, overflow }));
        }
      }
      await page.setViewportSize({ width: 320, height: 570 });
    }
    async function addsOne(trigger, selector) {
      const items = page.locator(selector);
      const count = await items.count();
      await trigger.tap();
      await items.nth(count).waitFor({ state: "attached" });
      assert.equal(await items.count(), count + 1);
    }

    await checkAnnouncementDialog(page, open);
    await open(preview + "attendance&eventId=worship-0", "#attendance-event-date");
    await checkWidths("#attendance-event-date", 120, 72);
    await checkWidths(".attendance-check-controls .segment", 44, 72);
    await button("사유 있음").tap();
    assert.equal(await button("사유 있음").getAttribute("aria-pressed"), "true");

    await open(preview + "member-home&state=attendance", 'button[class*="_expandTitle"]');
    await checkWidths('button[class*="_expandTitle"]', 100, 80);

    await open(preview + "prayer-reader", ".prayer-sharing-toggle");
    await checkWidths(".prayer-sharing-toggle", 80, 80);
    await page.locator(".prayer-sharing-toggle").tap();
    assert.equal(await page.locator(".prayer-sharing-toggle").getAttribute("aria-expanded"), "true");
    const sharingInset = await page.locator(".prayer-sharing-panel > p").first().evaluate(text => {
      const row = text.closest(".prayer-worship-row");
      const line = getComputedStyle(row, "::before");
      return text.getBoundingClientRect().left - row.getBoundingClientRect().left
        - parseFloat(line.left) - parseFloat(line.borderLeftWidth);
    });
    assert.ok(sharingInset >= 12, "Prayer sharing notice overlaps the vertical program line");

    await open(preview + "prayer-reader&edit=1&state=edit", ".prayer-add-row");
    await page.locator(".prayer-row-summary").filter({ hasText: "주님의 사랑" }).first().tap();
    await addsOne(page.locator(".prayer-add-link:visible").first(), ".prayer-extra-link");
    await addsOne(page.locator(".prayer-add-row"), ".prayer-edit-row");

    await open("/worship/preview?cue=1&first=1", 'li[id^="worship-"]');
    await checkWidths('li[id^="worship-"] > div[class*="_owner"]:not(:empty)', 80, 110);
    await button("큐시트 편집").tap();
    await button("항목 추가").tap();
    await addsOne(button("맨 처음"), 'form[aria-labelledby="cue-editor-title"] li[class*="_sortableCue"]');

    await open("/worship/preview?team=service&view=team&date=2026-12-27", "#worship-song-files");
    await checkWidths("#worship-song-files header button", 120, 80);
    await checkSundayDownloads(page);

    await open("/worship/preview?team=music&view=team", "main");
    await button("콘티 다시 편집").tap();
    await button("파트 추가").tap();
    await addsOne(page.locator('button[data-tone][class*="_preset"]').first(), 'button[aria-label^="파트 편집"]');
    await addsOne(button("곡 추가"), 'form ol[class*="_songs"] > li');

    await open("/worship/preview?team=music&view=team&draft=1", "main");
    await button("콘티 편집").tap();
    const response = page.getByRole("combobox", { name: "결단 찬양", exact: true });
    assert.equal(await response.evaluate(el => el.closest("fieldset").querySelector("button, input, select, textarea") === el), true);
    assert.ok((await response.boundingBox()).height >= 44);
    assert.ok(await response.evaluate(el => parseFloat(getComputedStyle(el).paddingInlineStart) >= 36));
    await response.selectOption({ label: "1. 예시 곡 A (G)" });
    const tracks = page.locator('form ol[class*="_songs"] > li');
    assert.equal(await tracks.count(), 3);
    assert.equal(await tracks.last().getByLabel("3. 결단 찬양").inputValue(), "예시 곡 A");
    await tracks.last().getByLabel("키", { exact: true }).fill("D");
    assert.equal(await tracks.first().getByLabel("키", { exact: true }).inputValue(), "G");
    await button("초안 저장").tap();
    await page.getByText("결단 찬양", { exact: true }).waitFor();
    await button("콘티 편집").tap();
    page.once("dialog", dialog => dialog.accept());
    await response.selectOption({ label: "2. 기존 예시 곡 (D)" });
    assert.equal(await tracks.count(), 3);
    assert.equal(await tracks.last().getByLabel("3. 결단 찬양").inputValue(), "기존 예시 곡");
    page.once("dialog", dialog => dialog.accept());
    await response.selectOption({ label: "새 곡 직접 입력" });
    assert.equal(await tracks.count(), 3);
    const newTitle = tracks.last().getByLabel("3. 결단 찬양");
    assert.equal(await newTitle.inputValue(), "");
    assert.equal(await newTitle.evaluate(el => el.validity.valueMissing), true);
    assert.equal(await tracks.last().getByLabel("키", { exact: true }).inputValue(), "");
    await newTitle.fill("새로운 예시 곡");
    await button("콘티 확정").tap();
    await page.getByText(/새로운 예시 곡$/).first().waitFor();
    await button("콘티 다시 편집").waitFor();

    await open(preview + "bulletin&edit=1", ".bulletin-management summary");
    await page.locator(".bulletin-management summary").first().tap();
    await button("만들기").tap();
    await button("웹 주보 만들기").tap();
    await page.locator(".web-bulletin-fields").waitFor();

    const note = { edition: "example", date: "2026-12-13", title: "조회 성공", body: "", applications: [], current: true, revision: null };
    await page.route("**/api/member-space", route => {
      const { op } = route.request().postDataJSON();
      return route.fulfill({ json: op === "filtered_archive" ? [note] : note });
    });
    await open(preview + "member-space&edit=notes", "main");
    await page.getByText(note.title, { exact: true }).first().waitFor();
    await open(preview + "member-bulletin&state=member", ".web-bulletin-reader-nav");
    await button("나눔").tap();
    await page.locator(".mx-note-trigger:visible").first().tap();
    await page.locator("dialog[open] textarea").first().waitFor();
    assert.deepEqual(errors, []);
  } finally {
    await context.close();
  }
}
