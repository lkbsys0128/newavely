import { mobileViewports } from "./mobile-viewports.mjs";
import assert from "node:assert/strict";
import { base } from "./routing-server.mjs";
import { appModuleLoader } from "../test/helpers/load-app-module.mjs";
const { themeKeys } = appModuleLoader()("src/lib/theme-preference.ts");

export async function checkP3CompactTargets(browser) {
  await compactTargets(browser, mobileViewports.compact, "en", "large", "dark");
  await compactTargets(browser, mobileViewports.standard, "ko", "default", "light");
  await compactTargets(browser, mobileViewports.wide, "en", "large", "light");
  console.log("P3 compact touch targets, calendar keyboard focus, song editing and note filtering passed");
}

async function compactTargets(browser, viewport, locale, textSize, theme) {
  const context = await browser.newContext({
    viewport, reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    await context.addCookies([
      { url: base, name: "newavely-locale", value: locale },
      { url: base, name: "newavely-text-size", value: textSize },
    ]);
    await context.addInitScript(({ keys, value }) => {
      localStorage.setItem(keys.preference, value);
      localStorage.setItem(keys.override, "light");
    }, { keys: themeKeys, value: theme });
    await context.route("**/*", route =>
      new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultNavigationTimeout(90000);
    // A streamed App Router response can retain a hidden copy of a fixture.
    // Keep the assertion on every visible control, rather than measuring that copy.
    const visible = selector => page.locator(selector).filter({ visible: true });
    const open = async (path, selector) => {
      const response = await page.goto(base + "/design-preview?" + path);
      assert.equal(response.status(), 200, path);
      await visible(selector).first().waitFor();
    };
    const targets = async (selector, description) => {
      const items = visible(selector);
      await items.first().waitFor();
      const boxes = await items.evaluateAll(nodes => nodes.map(el => {
        const r = el.getBoundingClientRect();
        return { label: el.getAttribute("aria-label") ?? el.textContent, width: r.width, height: r.height, left: r.left, right: r.right };
      }));
      assert.ok(boxes.length, description);
      assert.ok(boxes.every(b => b.width >= 43.99 && b.height >= 43.99 && b.left >= -0.5 && b.right <= page.viewportSize().width + 0.5),
        description + ": " + JSON.stringify(boxes));
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1), description + " page overflow");
    };
    const dates = '[class*="calendar-workspace"][class$="dates"] button';
    await open("view=calendar&state=member", dates);
    await targets(dates, viewport.width + "px calendar dates");
    const selected = visible(dates + '[aria-pressed="true"]');
    const original = await selected.getAttribute("aria-label");
    await selected.press("ArrowRight");
    assert.notEqual(await selected.getAttribute("aria-label"), original);
    assert.ok(await selected.evaluate(el => document.activeElement === el), "Calendar keyboard focus");
    await visible(dates).last().click();
    const lastDay = await selected.getAttribute("aria-label");
    await selected.press("ArrowRight");
    assert.notEqual(await selected.getAttribute("aria-label"), lastDay, "Calendar keyboard can cross a month");
    assert.ok(await selected.evaluate(el => document.activeElement === el), "Month change keeps calendar keyboard focus");

    await visible(".page-view-tabs button").last().click();
    const dayLinks = '#calendar-list h3 a[href^="/calendar?date="]';
    await targets(dayLinks, viewport.width + "px calendar agenda links");
    const dayLink = visible(dayLinks).first();
    const expectedDay = await dayLink.locator("time").getAttribute("datetime");
    await dayLink.click();
    await page.locator(`#calendar-selected-date:focus time[datetime="${expectedDay}"]`).waitFor();

    const song = ".prayer-generation-song-row";
    await open("view=prayer-generation", song);
    await targets(song + " > button", "Song archive and removal");
    const input = visible(song + " input").first();
    const archive = visible(song + " > button").first();
    const inputBox = await input.boundingBox();
    const archiveBox = await archive.boundingBox();
    if (viewport === mobileViewports.compact) assert.ok(inputBox && archiveBox && inputBox.y + inputBox.height <= archiveBox.y, "Small-screen song actions below input");
    await input.fill("A long descriptive song title for narrow screens");
    assert.equal(await input.inputValue(), "A long descriptive song title for narrow screens");

    await open("view=prayer&edit=1&state=edit", ".prayer-template-controls > summary");
    await visible(".prayer-template-controls > summary").click();
    await targets(".prayer-template-buttons > button:visible", "Template actions");
    const requests = 'button[aria-label^="' + (locale === "ko" ? "권한 요청" : "Request access") + '"]:visible';
    await open("view=permissions&state=member", requests);
    await targets(requests, "Individual permission requests");
    await open("view=members&state=participation", "#member-filters .member-extra-filters > summary");
    await targets("#member-filters .member-extra-filters > summary", "Member filters");
    await open("view=groups#group-detail", 'a[href*="/attendance?groupId="]');
    await targets('a[href*="/attendance?groupId="]:visible', "Group attendance");
    await open("view=member-space&edit=notes", ".mx-note-history-filters button");
    await targets(".mx-note-history-filters button", "Personal note filters");
    await visible(".mx-note-history-filters button").last().click();
    assert.equal(await visible(".mx-note-history-filters button").last().getAttribute("aria-pressed"), "true");
  } finally {
    await context.close();
  }
}
