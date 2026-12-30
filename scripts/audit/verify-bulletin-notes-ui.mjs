import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || "playwright");
const origin = new URL(process.env.UI_URL || "http://127.0.0.1:3188").origin;
assert.equal(new URL(origin).hostname, "127.0.0.1");
const browser = await chromium.launch({ executablePath: process.env.BROWSER_EXECUTABLE });
try {
  for (const [locale, theme] of [["ko", "dark"], ["en", "light"]]) {
    const page = await browser.newPage({ reducedMotion: "reduce", hasTouch: true });
    const errors = [];
    page.on("pageerror", e => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.context().addCookies([{ name: "newavely-locale", value: locale, url: origin }]);
    await page.addInitScript(value => localStorage.setItem("newavely-theme", value), theme);
    const note = { body: "", revision: null, edition: "fixture", date: "2026-12-13" };
    let offline = false;
    await page.route("**/*", async route => {
      const request = route.request();
      const url = new URL(request.url());
      if (url.origin !== origin) return route.abort();
      if (url.pathname === "/api/member-space") {
        const { op, args } = request.postDataJSON();
        if (op === "save") {
          if (offline) return route.fulfill({ status: 503, json: { error: "retry" } });
          note.body = args.body;
          note.revision = "1";
        }
        return route.fulfill({ json: note });
      }
      return request.method() === "GET" ? route.continue() : route.abort();
    });
    const capture = async name => {
      await page.screenshot({ path: `output/bulletin-notes/${locale}-${name}.png` });
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), name);
    };
    await page.goto(origin + "/design-preview?view=member-home&state=guest");
    const login = page.locator(".mx-guest-access .google-button");
    await login.waitFor();
    for (const width of [320, 360, 390, 430, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await capture("home-" + width);
      assert.ok(await login.evaluate(el => {
        const range = document.createRange();
        range.selectNodeContents(el);
        return range.getClientRects().length === 1 && el.scrollWidth <= el.clientWidth;
      }), locale + " login " + width);
    }
    await page.setViewportSize({ width: 390, height: 844 });
    const url = origin + "/design-preview?view=member-bulletin";
    await page.goto(url);
    const sharing = page.getByRole("button", { name: locale === "ko" ? "나눔" : "Sharing", exact: true });
    const trigger = page.locator(".mx-note-trigger");
    const panel = page.locator("dialog.mx-notes");
    const editor = panel.locator("textarea");
    await sharing.waitFor();
    assert.equal(await trigger.count(), 0);
    await sharing.tap();
    await trigger.waitFor();
    await capture("sharing");
    await page.setViewportSize({ width: 390, height: 360 });
    // Wait for the landscape layout to settle before recording the return position.
    await trigger.scrollIntoViewIfNeeded();
    await trigger.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const position = await page.evaluate(() => window.scrollY);
    assert.ok(position > 0);
    assert.ok(await trigger.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return !["fixed", "sticky"].includes(getComputedStyle(el).position) &&
        el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
    }));
    await trigger.tap();
    await panel.locator("header button").tap();
    await panel.waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => window.scrollY), position);
    await page.setViewportSize({ width: 390, height: 844 });
    await trigger.tap();
    await editor.waitFor();
    await capture("dialog");
    await editor.fill("Personal test");
    await page.goBack();
    await panel.waitFor({ state: "hidden" });
    assert.equal(await sharing.getAttribute("aria-pressed"), "true");
    await trigger.tap();
    assert.equal(await editor.inputValue(), "Personal test");
    await panel.getByRole("status").getByText(locale === "ko" ? "저장됨" : "Saved").waitFor();
    assert.equal(note.body, "Personal test");
    for (const action of ["outside", "escape", "close"]) {
      if (action === "outside") await page.touchscreen.tap(4, 40);
      if (action === "escape") await page.keyboard.press("Escape");
      if (action === "close") await panel.locator("header button").tap();
      await panel.waitFor({ state: "hidden" });
      assert.equal(await sharing.getAttribute("aria-pressed"), "true");
      if (action !== "close") await trigger.tap();
    }
    offline = true;
    await trigger.tap();
    await editor.fill("Keep this draft");
    await page.goBack();
    await trigger.locator("span").waitFor();
    offline = false;
    await trigger.tap();
    assert.equal(await editor.inputValue(), "Keep this draft");
    await panel.locator('[role="alert"] button').tap();
    await panel.getByRole("status").getByText(locale === "ko" ? "저장됨" : "Saved").waitFor();
    assert.equal(note.body, "Keep this draft");
    await page.goto(url + "&state=guest#notes");
    await panel.locator(".mx-login").waitFor();
    await page.goBack();
    await panel.waitFor({ state: "hidden" });
    assert.equal(await sharing.getAttribute("aria-pressed"), "true");
    assert.deepEqual(errors, []);
    console.log("PASS", locale, theme);
    await page.close();
  }
} finally {
  await browser.close();
}
