import assert from "node:assert/strict";
import { base, recordsCookie } from "./routing-server.mjs";

// Locator.tap can scroll the page before touching the sticky header.
async function tapHome(page) {
  const box = await page.locator(".brand:visible").first().boundingBox();
  assert.ok(box);
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

export async function checkPageReturn(browser) {
  const context = await browser.newContext({
    viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true,
    reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    await context.addCookies([recordsCookie()]);
    await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(60000);
    const responses = {
      sessions: { items: [], groupName: "Fixture", groupMembers: Array.from({ length: 16 },
        (_, i) => ({ name: "Member " + i, leader: !i, self: i === 1, avatar: null })) },
      worship_status: { state: "closed" },
      group_prayers: { items: [] },
    };
    let pending;
    await page.route(base + "/api/member-space", async route => {
      const op = route.request().postDataJSON().op;
      if (op === "sessions") await pending;
      await route.fulfill({ json: responses[op] ?? [] });
    });
    const paint = () => page.evaluate(() => new Promise(done => requestAnimationFrame(() => requestAnimationFrame(done))));
    const measure = () => page.evaluate(() => ({ y: scrollY, max: document.documentElement.scrollHeight - innerHeight,
      overflow: document.documentElement.scrollWidth - innerWidth }));
    const group = "/community?kind=group";
    for (const [path, selector, mode] of [
      ["/design-preview?view=calendar#calendar-list", "#calendar-list"],
      ["/design-preview?view=audit", ".audit-row"],
      ["/design-preview?view=overview", "main h1"],
      ["/community?kind=prayer", "main h1"],
      ["/community", ".mx-worship-toggle"],
      [group, ".mx-group-members", "slow"],
      [group, ".mx-group-members", "rotate"],
      [group, ".mx-group-members", "manual"],
    ]) {
      console.log("Checking return", path, mode ?? "same viewport");
      await page.goto(base + path);
      const section = page.locator(selector).first();
      await section.waitFor();
      await page.locator("main h1 button:enabled").first().waitFor({ timeout: 10000 });
      if (path === "/community") {
        await section.tap();
        await page.locator(".mx-worship-panel [role=status]").waitFor();
      }
      if (path === group) {
        await page.locator(".mx-group-prayers summary").first().tap();
        await page.locator(".mx-group-prayers[open]").first().waitFor({ timeout: 3000 });
      }
      await paint();
      await page.evaluate(() => scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * 0.72, behavior: "instant" }));
      await paint();
      const before = await measure();
      assert.ok(before.y > 5, path + " needs a scrollable fixture");
      await tapHome(page);
      await page.waitForURL(base + "/");
      await page.locator("main h1").first().waitFor({ timeout: 10000 });
      if (mode === "rotate") await page.setViewportSize({ width: 390, height: 844 });
      let release;
      pending = new Promise(resolve => { release = resolve; });
      try {
        await page.goBack();
        await page.waitForURL(base + path);
        await page.locator("main h1").first().waitFor({ timeout: 10000 });
        // Keep the real session read pending past the former five-second cutoff.
        if (mode === "slow") {
          await page.locator("main [data-return-loading]").first().waitFor();
          await page.waitForTimeout(6500);
        }
        if (mode === "manual") {
          await page.keyboard.press("Home");
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        }
      } finally {
        release();
      }
      await section.waitFor();
      if (path === group) await page.locator(".mx-group-prayers[open]").first().waitFor({ timeout: 10000 });
      if (path === "/community") {
        await page.locator(".mx-worship-panel [role=status]").waitFor({ timeout: 5000 });
        assert.equal(await section.getAttribute("aria-expanded"), "true");
      }
      await paint();
      const after = await measure();
      const expected = mode === "rotate" ? before.y / before.max * after.max : mode === "manual" ? 0 : before.y;
      assert.ok(Math.abs(after.y - expected) <= 5, JSON.stringify({ path, mode, before, after }));
      assert.ok(after.overflow <= 1, path + " overflow");
    }
    await checkCalendarReturn(page, paint);
    await checkShareLink(page);
    await checkNestedReturn(page, paint, measure);
    console.log("Page return passed", browser.browserType().name());
  } finally {
    await context.close();
  }
}

async function checkCalendarReturn(page, paint) {
  const calendar = base + "/design-preview?view=calendar&state=member";
  const day = date => calendar + "&date=" + date + "#calendar-selected-date";
  const agenda = date => page.locator(`#calendar-selected-date time[datetime="${date}"]`);
  const selected = page.locator("#calendar-month button[data-tab-swipe][aria-pressed=true]");
  // Test the first history entry with a real fragment, before switching tabs in the app.
  const directList = calendar + "&date=2027-01-03#calendar-list";
  const directLink = page.locator('#calendar-list a[href="/calendar?date=2027-01-10#calendar-selected-date"]');
  await page.goto(directList);
  await directLink.waitFor();
  await directLink.press("Enter");
  await agenda("2027-01-10").waitFor();
  await page.locator("#calendar-selected-date:focus").waitFor();
  await page.goBack();
  await directLink.waitFor();
  await paint();
  assert.equal(page.url(), directList);
  assert.ok(await directLink.evaluate(link => document.activeElement === link), "First Back to a direct calendar list");

  await page.goto(day("2027-01-03"));
  await page.locator("main h1 button:enabled").first().waitFor();
  const before = await page.evaluate(() => [history.length, performance.timeOrigin]);

  await page.locator("#calendar-month button[data-tab-swipe]").last().tap();
  await agenda("2027-01-31").waitFor();
  await selected.press("ArrowRight");
  await agenda("2027-02-01").waitFor();
  await paint();
  assert.equal(page.url(), day("2027-02-01"));
  assert.ok(await selected.evaluate(el => document.activeElement === el), "Focus follows the new month");
  assert.deepEqual(await page.evaluate(() => [history.length, performance.timeOrigin]), before);

  await page.locator(".page-view-tabs:visible button").last().tap();
  await page.locator("#calendar-list").waitFor();
  await page.locator("#calendar-list header").getByRole("button", { name: /^(다음 달|Next month)$/ }).tap();
  const list = calendar + "&date=2027-03-01#calendar-list";
  await page.waitForURL(list);
  await page.goBack();
  await agenda("2027-02-01").waitFor();
  assert.equal(page.url(), day("2027-02-01"));
  await page.goForward();
  await page.locator("#calendar-list").waitFor();
  assert.equal(page.url(), list);
  await page.locator("#calendar-list header").getByRole("button", { name: /^(오늘|Today)$/ }).tap();
  await page.waitForURL(calendar + "&date=2026-12-20#calendar-list");

  // A date in the list opens its own agenda, independently of the selected day.
  const dateLink = '#calendar-list a[href="/calendar?date=2026-12-27#calendar-selected-date"]';
  const origin = await page.evaluate(() => performance.timeOrigin);
  await page.locator(dateLink).press("Enter");
  await agenda("2026-12-27").waitFor();
  await page.locator("#calendar-selected-date:focus").waitFor();
  assert.equal(page.url(), day("2026-12-27"));
  assert.equal(await selected.innerText(), "27");
  assert.equal(await page.evaluate(() => performance.timeOrigin), origin);
  await page.goBack();
  await page.locator(dateLink + ":focus").waitFor();
  assert.equal(page.url(), calendar + "&date=2026-12-20#calendar-list");
  await page.goForward();
  await agenda("2026-12-27").waitFor();
  await page.locator("#calendar-selected-date:focus").waitFor();
  await page.goBack();
  await page.locator(dateLink + ":focus").waitFor();

  await page.locator(".page-view-tabs:visible button").first().tap();
  await agenda("2026-12-20").waitFor();
  await page.locator("#calendar-month button[data-tab-swipe]").first().tap();
  await agenda("2026-12-01").waitFor();
  await page.reload();
  await agenda("2026-12-01").waitFor();
  assert.equal(page.url(), calendar + "&date=2026-12-01#calendar-month");
  assert.equal(await selected.innerText(), "1");

  const sections = page.locator(".page-view-tabs:visible button:visible");
  await sections.first().press("ArrowRight");
  await page.waitForURL(calendar + "&date=2026-12-01#calendar-list");
  await sections.last().and(page.locator('[aria-pressed="true"]:focus')).waitFor();
  await page.keyboard.press("ArrowLeft");
  await sections.first().and(page.locator('[aria-pressed="true"]:focus')).waitFor();
  await agenda("2026-12-01").waitFor();
  assert.equal(page.url(), calendar + "&date=2026-12-01#calendar-month");
  assert.equal(await selected.innerText(), "1");

  for (const query of ["2027-02-29", "2027-01-03&date=2027-01-04"]) {
    await page.goto(day(query));
    await agenda("2026-12-20").waitFor();
    assert.equal(await selected.getAttribute("aria-current"), "date");
  }
}

async function checkShareLink(page) {
  console.log("Checking share link preview and copy fallback");
  await page.goto(base + "/design-preview?view=calendar&state=member&date=2026-12-20#calendar-selected-date");
  await page.locator("main h1 button:enabled").first().waitFor();
  const trigger = page.getByRole("button", { name: /^(공유하기|Share) · 성탄 예배 준비 모임$/ });
  const sheet = page.locator(".prayer-share-dialog:modal");
  const copy = sheet.getByRole("button", { name: /^(링크 복사|Copy link)$/ });
  const field = sheet.getByRole("textbox", { name: /^(공유 링크|Share link)$/ });
  const close = sheet.getByRole("button", { name: /^(닫기|Close)$/ });
  const expected = base + "/calendar?date=2026-12-20#calendar-selected-date";

  // Only synthetic fixtures: record exactly what the copy action would write.
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async value => { window.__testCopiedShare = value; },
    } });
  });
  await trigger.tap();
  await field.waitFor();
  assert.equal(await field.inputValue(), expected);
  assert.ok(await field.evaluate(el => el.readOnly && el.getBoundingClientRect().width > 0));
  await copy.tap();
  await sheet.getByRole("button", { name: /^(링크를 복사했습니다\.|Link copied\.)$/ }).waitFor();
  assert.equal(await page.evaluate(() => window.__testCopiedShare), expected);
  assert.equal(await field.inputValue(), expected);
  await close.tap();
  await sheet.waitFor({ state: "hidden" });

  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async () => { throw new Error("Clipboard unavailable"); },
    } });
  });
  await trigger.tap();
  await copy.tap();
  await sheet.getByRole("alert").waitFor();
  assert.equal(await field.inputValue(), expected);
  await field.tap();
  await page.waitForFunction(() => {
    const active = document.activeElement;
    return active instanceof HTMLTextAreaElement && active.selectionStart === 0 && active.selectionEnd === active.value.length;
  });
  assert.equal(await field.evaluate(el => el.selectionEnd - el.selectionStart), expected.length);
  await close.tap();
  await sheet.waitFor({ state: "hidden" });
}

async function checkNestedReturn(page, paint, measure) {
  const member = page.getByRole("region", { name: /^(멤버별|By member)$/ }).locator("button[aria-expanded]").nth(2);
  const template = page.locator(".prayer-template-controls");
  const row = page.locator(".prayer-row-summary").nth(1);
  const songs = page.locator("#worship-song-files");
  const song = songs.locator("button[aria-expanded]").first();
  for (const [path, target, strip] of [
    ["/design-preview?view=attendance&eventId=worship-0#attendance-members", member],
    ["/design-preview?view=prayer-reader&edit=1&state=edit", row],
    ["/worship/preview?team=service&view=team", song],
    ["/design-preview?view=members", page.locator('[data-return-scroll="members"]'), true],
    ["/design-preview?view=new-family", page.locator('[data-return-scroll="family-stages"]'), true],
  ]) {
    console.log("Checking nested return", path);
    await page.goto(base + path);
    await page.locator("main h1 button:enabled").first().waitFor();
    if (target === row) await template.locator("summary").first().tap();
    if (target === song) await songs.locator("summary").first().tap();
    await target.waitFor();
    await target.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    if (strip) {
      await target.evaluate(el => el.scrollTo({ left: el.scrollWidth, behavior: "instant" }));
    } else {
      await target.tap(target === member ? { position: { x: 18, y: 22 } } : {});
    }
    const ready = async () => {
      if (target === row) await template.locator("select:enabled").waitFor();
      if (target === song) await songs.locator("details[open] div[id]:not([hidden]) ol").first().waitFor();
      if (!strip) assert.equal(await target.getAttribute("aria-expanded"), "true", path);
      await paint();
    };
    await ready();
    const left = await target.evaluate(el => el.scrollLeft);
    if (strip) assert.ok(left > 10, path + " needs horizontal overflow");
    const before = await measure();
    await tapHome(page);
    await page.waitForURL(base + "/");
    await page.locator("main h1").first().waitFor();
    await page.goBack();
    await page.waitForURL(base + path);
    await target.waitFor();
    await paint();
    await ready();
    const after = await measure();
    assert.ok(Math.abs(after.y - before.y) <= 5, JSON.stringify({ path, before, after }));
    assert.ok(after.overflow <= 1, path);
    if (strip) assert.ok(Math.abs(await target.evaluate(el => el.scrollLeft) - left) <= 1, path);
  }
}
