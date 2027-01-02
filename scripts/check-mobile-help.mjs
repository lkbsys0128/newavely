import assert from "node:assert/strict";
import { applyLegacyLayout } from "./check-planner-layout.mjs";
import { base, sermonPreviewCookie } from "./routing-server.mjs";

async function checkButton(button, label) {
  const target = await button.evaluate(el => {
    const box = el.getBoundingClientRect();
    const heading = (el.closest(".collection-heading") ?? el.closest("h1")).getBoundingClientRect();
    const x = box.left + box.width / 2;
    const y = box.top + box.height / 2;
    return {
      x, y, width: box.width, height: box.height, top: box.top, bottom: box.bottom,
      rightGap: heading.right - box.right, overflow: document.documentElement.scrollWidth - innerWidth,
      visible: [box.top + 2, y, box.bottom - 2].every(py => el.contains(document.elementFromPoint(x, py))),
    };
  });
  const message = label + " " + JSON.stringify(target);
  assert.ok(target.width >= 44 && target.height >= 44 && target.visible, message);
  assert.ok(Math.abs(target.rightGap) <= 1 && target.overflow <= 1, message);
  return target;
}

async function checkCommunityTitle(page, width, size) {
  const heading = page.locator("main .collection-heading h1");
  const button = heading.locator('button[aria-controls="page-help"]');
  const bounds = await heading.evaluate(el => {
    const title = el.firstChild;
    const range = document.createRange();
    range.selectNodeContents(title);
    const text = range.getBoundingClientRect();
    const box = el.getBoundingClientRect();
    range.setStart(title, "My ".length);
    return {
      title: title.textContent,
      lines: range.getClientRects().length,
      font: parseFloat(getComputedStyle(el).fontSize),
      fits: text.width > 0 && text.left >= box.left - 1 && text.right <= box.right + 1 &&
        text.top >= box.top - 1 && text.bottom <= box.bottom + 1 &&
        text.right <= el.querySelector("button").getBoundingClientRect().left,
    };
  });
  const message = JSON.stringify({ width, size, ...bounds });
  assert.equal(bounds.title, "My community");
  assert.ok(bounds.lines === 1 && bounds.fits, message);
  await checkButton(button, message);
  return bounds.font;
}

async function checkEnglishCommunity(page) {
  await page.goto(base + "/community");
  await page.addStyleTag({ content: "nextjs-portal{display:none!important} html,.collection-heading h1,.mx-bottom *{transition:none!important}" });
  const dock = page.locator('.mx-bottom[lang="en"]');
  await dock.locator('a[href="/community"][aria-current="page"]').waitFor();
  await page.evaluate(() => document.fonts.ready);
  for (const width of [320, 360, 390, 412, 430]) {
    await page.setViewportSize({ width, height: 740 });
    let defaultFont;
    let defaultTitleFont;
    for (const size of ["small", "default", "large", "larger", "largest"]) {
      const labels = await dock.evaluate((nav, size) => {
        document.documentElement.dataset.textSize = size;
        return [...nav.querySelectorAll("a")].map(link => {
          const span = link.querySelector("span");
          const range = document.createRange();
          range.selectNodeContents(span);
          const text = range.getBoundingClientRect();
          const box = link.getBoundingClientRect();
          return {
            name: span.textContent,
            font: parseFloat(getComputedStyle(span).fontSize),
            lines: range.getClientRects().length,
            fits: text.width > 0 && text.left >= box.left - 1 && text.right <= box.right + 1 &&
              text.top >= box.top && text.bottom <= box.bottom && box.left >= 0 && box.right <= innerWidth + 1,
            tappable: box.width >= 44 && box.height >= 44 &&
              link.contains(document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2)),
          };
        });
      }, size);
      const titleFont = await checkCommunityTitle(page, width, size);
      if (size === "default") defaultTitleFont = titleFont;
      if (size === "largest") assert.ok(titleFont > defaultTitleFont, "Title should enlarge at " + width);
      assert.deepEqual(labels.map(label => label.name), ["Home", "Bulletin", "Community", "My Space"]);
      const community = labels.find(label => label.name === "Community");
      if (size === "default") defaultFont = community.font;
      if (size === "largest") assert.ok(community.font > defaultFont, "Community should enlarge at " + width);
      for (const label of labels) {
        assert.ok(label.lines === 1 && label.fits && label.tappable,
          "English dock " + JSON.stringify({ width, size, ...label }));
      }
    }
  }
}

export async function checkMobileHelp(browser) {
  const chrome = browser.browserType().name() === "chromium";
  for (const [locale, legacy] of [["ko", false], ["en", chrome]]) {
    const portrait = { width: 320, height: 568 };
    const landscape = { width: 568, height: 320 };
    const context = await browser.newContext({ viewport: portrait, isMobile: true, hasTouch: true,
      reducedMotion: "reduce", serviceWorkers: "block" });
    try {
      context.setDefaultTimeout(15000);
      context.setDefaultNavigationTimeout(60000);
      await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
      await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
      await context.addCookies([{ url: base, name: "newavely-locale", value: locale },
        { url: base, name: "newavely-text-size", value: "largest" }]);
      const page = await context.newPage();
      const help = page.locator('main h1 button[aria-controls="page-help"]:enabled');
      async function checkRotation(scenario) {
        await help.waitFor();
        for (const viewport of [portrait, landscape, portrait]) {
          await page.setViewportSize(viewport);
          await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
          // Test the initial viewport. Locator.tap() can scroll an obscured control into view.
          const point = await checkButton(help, JSON.stringify({ locale, scenario, viewport }));
          await page.touchscreen.tap(point.x, point.y);
          await page.locator("#page-help[open] button").first().tap();
          await page.locator("#page-help[open]").waitFor({ state: "hidden" });
        }
      }

      // Only the sermon check below emulates legacy CSS.
      const notes = [27, 20].map(day => ({
        edition: "sample-" + day, date: "2026-12-" + day, title: "Sunday sermon", prayer: false,
      }));
      await page.route(base + "/api/member-space", route => route.fulfill({ json: notes }));
      await page.goto(base + "/design-preview?view=member-space");
      await page.locator(".mx-recent-list .mx-entry").nth(1).waitFor();
      await checkRotation("records");
      await page.unroute(base + "/api/member-space");

      // Visit Community as a guest before adding the sermon editor session.
      if (locale === "en") {
        await checkEnglishCommunity(page);
        await page.setViewportSize(portrait);
      }

      for (const draft of [false, true]) {
        if (draft) await context.addCookies([sermonPreviewCookie()]);
        await page.goto(base + "/bulletin/sermon/2027-01-03" + (draft ? "?preview=1" : ""));
        await page.locator(draft ? "[data-sermon-preview]" : "[data-sermon-notice]").waitFor();
        assert.equal(await page.locator("html").getAttribute("data-text-size"), "largest");
        if (legacy) await applyLegacyLayout(page);
        await checkRotation("sermon " + (draft ? "preview" : "notice"));
      }
    } finally {
      await context.close();
    }
  }
}
