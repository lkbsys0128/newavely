import assert from "node:assert/strict";
import { mobileViewports } from "./mobile-viewports.mjs";
import { base, recordsCookie } from "./routing-server.mjs";

const paths = ["/space/notes", "/space/prayers", "/space/attendance", "/community?kind=group", "/profile", "/space/rotations"];
const notes = [27, 20].map(day => ({
  edition: "fixture-" + day, date: "2026-12-" + day, title: "우리와 함께하시는 하나님을 신뢰하며 새해를 맞이하는 기도",
}));
const responses = {
  recent: notes, filtered_archive: notes, history: [],
  my_shared_prayer_history: { counts: { prayer: 0, group: 0 }, items: [], more: false },
  sessions: { items: [], groupMembers: [], groupName: "Fixture" },
};

export async function checkRecordsReturn(browser) {
  const context = await browser.newContext({ viewport: { width: 568, height: 320 },
    isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block" });
  try {
    await context.addCookies([recordsCookie(), { url: base, name: "newavely-text-size", value: "largest" }]);
    await context.addInitScript(() => Object.defineProperty(navigator, "standalone", { value: true }));
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    page.setDefaultNavigationTimeout(60000);
    let pending;
    await page.route(base + "/api/member-space", async route => {
      const { op } = route.request().postDataJSON();
      if (op === "recent") await pending;
      await route.fulfill({ json: responses[op] });
    });
    await page.route("**/rest/v1/rpc/member_rotations", route => route.fulfill({ json: { lists: [], setup: [] } }));
    await page.goto(base + "/space");
    const loaded = page.locator(".mx-recent-list .mx-entry").nth(1);
    await loaded.waitFor();
    const links = page.locator(".mx-record-links a");
    assert.deepEqual(await links.evaluateAll(els => els.map(el => el.getAttribute("href"))), paths);
    const paint = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    async function checkLink(index, manual = false) {
      const path = paths[index];
      const link = links.nth(index);
      const position = () => link.evaluate(el => {
        const box = el.getBoundingClientRect();
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        return { scroll: scrollY, x, y, visible: el.contains(document.elementFromPoint(x, y)) };
      });
      await link.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
      await paint();
      const before = await position();
      assert.ok(before.scroll > 0 && before.visible, path + " before " + JSON.stringify(before));
      await page.touchscreen.tap(before.x, before.y);
      await page.waitForURL(base + path);
      await page.locator("main h1").first().waitFor();
      let release;
      pending = new Promise(resolve => { release = resolve; });
      try {
        await page.goBack();
        await page.waitForURL(base + "/space");
        await link.waitFor();
        await paint();
        const verify = async phase => {
          const after = await position();
          assert.ok(after.visible && Math.abs(after.scroll - before.scroll) <= 2 && Math.abs(after.y - before.y) <= 2,
            JSON.stringify({ path, phase, before, after }));
        };
        await verify("loading");
        if (manual) {
          await page.keyboard.press("Home");
          await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
        }
        release();
        await loaded.waitFor();
        await paint();
        if (manual) assert.equal(await page.evaluate(() => scrollY), 0);
        else await verify("loaded");
      } finally {
        release();
      }
    }
    for (const index of paths.keys()) await checkLink(index);
    // The portrait dock is restored when leaving the profile.
    await page.setViewportSize(mobileViewports.standard);
    await paint();
    await checkLink(paths.indexOf("/profile"));
    await checkLink(0, true);
    console.log("Records return passed", browser.browserType().name());
  } finally {
    await context.close();
  }
}
