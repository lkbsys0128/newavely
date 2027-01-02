import { mobileViewports } from "./mobile-viewports.mjs";
import assert from "node:assert/strict";
import { base } from "./routing-server.mjs";

const settle = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));

async function visit(page, path, ready) {
  const response = await page.goto(base + path);
  assert.equal(response.status(), 200, path);
  await ready.waitFor();
  await page.evaluate(() => document.fonts.ready);
}

async function reachable(button) {
  await button.evaluate(el => el.scrollIntoView({ block: "center", inline: "nearest" }));
  await button.page().waitForFunction(() => document.fonts.status === "loaded");
  await settle(button.page());
  assert.ok(await button.evaluate(el => {
    const r = el.getBoundingClientRect();
    return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
      r.top >= 0 && r.bottom <= innerHeight &&
      el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
  }), "A mobile action is clipped or covered: " + await button.innerText());
}

async function checkEmptySearch(region) {
  const field = region.getByRole("searchbox");
  const notice = region.locator("[data-inline-search] [role=status]:visible");
  await field.fill("no-matching-person");
  await field.blur();
  await notice.waitFor();
  await settle(field.page());
  const input = await field.boundingBox();
  assert.ok(input && input.y >= 0);
  assert.ok(await notice.evaluate((el, inputBottom) => {
    const rect = el.getBoundingClientRect();
    const dock = document.querySelector(".mx-bottom")?.getBoundingClientRect();
    const limit = dock?.height ? dock.top - 32 : innerHeight;
    return rect.top >= inputBottom - 1 && rect.top - inputBottom < 32 &&
      rect.bottom <= limit && rect.left >= 0 && rect.right <= innerWidth &&
      el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1 &&
      el.contains(document.elementFromPoint(rect.left + rect.width / 2, rect.bottom - 2));
  }, input.y + input.height), "Empty results must be readable directly below the search field");
  await field.fill("");
  await notice.waitFor({ state: "hidden" });
}

async function checkNestedKeyboard(page) {
  const heading = page.locator("main").getByRole("heading", { level: 1 });
  await visit(page, "/guide", heading);
  // Wait for a real client interaction before adding the fixture. The first
  // server-rendered heading can be visible before React hydrates the page.
  await heading.getByRole("button").click();
  await page.locator("#page-help:modal").waitFor();
  await page.locator("#page-help header button").click();
  await page.locator("#page-help").waitFor({ state: "hidden" });
  // Use the actual management overlay layout, with enough content to make its
  // inner section scroll rather than the full-screen dialog or the page.
  await page.evaluate(() => {
    const modal = document.createElement("dialog");
    modal.className = "management-overlay";
    modal.id = "p9-keyboard-fixture";
    modal.innerHTML = '<section><label>First<input aria-label="First"></label><div style="height:380px"></div><label>Second<input aria-label="Second"></label><div style="height:380px"></div><button type="button">Done</button></section>';
    // The fixture has its own host outside React's managed page content.
    const host = document.createElement("div");
    host.id = "p9-keyboard-host";
    host.className = "main-content";
    host.append(modal);
    document.body.append(host);
    modal.showModal();
  });
  const modal = page.locator("#p9-keyboard-fixture");
  const first = modal.getByRole("textbox", { name: "First" });
  const second = modal.getByRole("textbox", { name: "Second" });
  await first.focus();
  await settle(page);
  const originalScroll = await page.evaluate(() => scrollY);
  const simulate = (height, scale) => page.evaluate(({height, scale}) => {
    Object.defineProperty(visualViewport, "height", { configurable: true, value: height });
    Object.defineProperty(visualViewport, "scale", { configurable: true, value: scale });
    visualViewport.dispatchEvent(new Event("resize"));
  }, {height, scale});
  // A pinch zoom without a keyboard must not toggle keyboard-only layout.
  await simulate(page.viewportSize().height / 2, 2);
  await settle(page);
  assert.equal(await page.locator("html[data-keyboard]").count(), 0);
  await simulate(300, 1);
  await page.waitForSelector("html[data-keyboard]");
  await second.evaluate(el => el.focus({ preventScroll: true }));
  await page.waitForFunction(() => {
    const field = document.querySelector('#p9-keyboard-fixture input[aria-label="Second"]');
    const rect = field.getBoundingClientRect();
    const scroller = field.closest("section");
    const area = scroller.getBoundingClientRect();
    return scroller.scrollTop > 0 && rect.top >= area.top && rect.bottom <= Math.min(area.bottom, visualViewport.height);
  });
  assert.equal(await page.evaluate(() => scrollY), originalScroll);
  // Manually scroll to the action. The resize observer must not snap to the
  // focused input just because its scroll container was scrolled.
  const done = modal.getByRole("button", { name: "Done" });
  // Let the initial focus/resize observation finish; then simulate scrolling
  // the inner panel itself, not scrollIntoView (which also scrolls ancestors
  // using the real, unsimulated layout viewport).
  await settle(page);
  await modal.locator("section").evaluate(el => { el.scrollTop = el.scrollHeight; });
  await settle(page);
  const action = await done.evaluate(el => {
    const rect = el.getBoundingClientRect();
    const scroller = el.closest("section");
    const area = scroller.getBoundingClientRect();
    const visibleBottom = visualViewport.offsetTop + visualViewport.height;
    return { top: rect.top, bottom: rect.bottom, visibleBottom, panelTop: area.top,
      panelBottom: area.bottom, scrollTop: scroller.scrollTop, scrollHeight: scroller.scrollHeight,
      clientHeight: scroller.clientHeight, hit: el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)) };
  });
  assert.ok(action.top >= action.panelTop && action.bottom <= Math.min(action.panelBottom, action.visibleBottom) + 1 && action.hit,
    "Nested save action is covered: " + JSON.stringify(action));
  assert.ok(await second.evaluate(el => document.activeElement === el), "Scrolling must not blur or snap back to the field");
  await page.evaluate(() => {
    delete visualViewport.height;
    delete visualViewport.scale;
    visualViewport.dispatchEvent(new Event("resize"));
  });
  await page.waitForSelector("html[data-keyboard]", { state: "detached" });
  await modal.evaluate(el => { el.close(); el.parentElement.remove(); });
}

export async function checkP9MobileLayout(browser) {
  for (const [viewport, lang, size, colorScheme] of [
    [mobileViewports.compact, "en", "largest", "dark"],
    [mobileViewports.standard, "ko", "default", "light"],
    [mobileViewports.wide, "ko", "large", "light"],
  ]) {
    const context = await browser.newContext({ viewport, colorScheme, reducedMotion: "reduce", serviceWorkers: "block" });
    const page = await context.newPage();
    await context.addCookies([
      { url: base, name: "newavely-locale", value: lang },
      { url: base, name: "newavely-text-size", value: size },
    ]);
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    try {
      const panel = page.locator("section[aria-labelledby=monthly-graduates-title]");
      const add = panel.getByRole("button", { name: /^(추가|Add) 가상 새가족/ }).first();
      const save = panel.getByRole("button", { name: /^(명단 저장|Save list)$/ });
      await visit(page, "/design-preview?view=new-family&state=graduation-roster#new-family-graduates", add);
      await checkEmptySearch(panel);
      await add.click();
      await reachable(save);
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "Graduation controls overflow");
      // This is a local draft. Clean it up instead of saving a real list.
      await panel.getByRole("button", { name: /변경 취소$|^Discard changes$/ }).evaluate(el => el.scrollIntoView({ block: "center" }));
      page.once("dialog", dialog => dialog.accept());
      await panel.getByRole("button", { name: /변경 취소$|^Discard changes$/ }).click();
      await panel.and(page.locator("[data-pwa-blocked=false]")).waitFor();

      if (viewport === mobileViewports.compact) {
        const roster = page.getByRole("region", { name: "By member" });
        await visit(page, "/design-preview?view=attendance&eventId=worship-0#attendance-members", roster.getByRole("searchbox"));
        await checkEmptySearch(roster);
        await roster.getByRole("searchbox").fill("박예시");
        const member = roster.getByRole("button", { name: /박예시/, expanded: false });
        await reachable(member);
        await member.click();
        assert.ok(await roster.evaluate(el => el.scrollWidth <= el.clientWidth + 1), "Attendance history overflows");

        const select = page.getByRole("combobox", { name: "Select group" });
        await visit(page, "/design-preview?view=groups#group-detail", select);
        await select.selectOption("group-2");
        const link = page.locator('a[href^="/members/"][href*="from=groups"]:visible').first();
        await reachable(link);
      } else if (viewport === mobileViewports.wide) {
        await checkNestedKeyboard(page);
      }
      console.log("P9 mobile layout passed:", viewport, lang, size, colorScheme);
    } finally {
      await context.close();
    }
  }
}
