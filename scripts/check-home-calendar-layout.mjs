import assert from "node:assert/strict";
import { base } from "./routing-server.mjs";

export async function checkHomeCalendarLayout(browser) {
  const portrait = { width: 390, height: 844 };
  const landscape = { width: 844, height: 390 };
  const context = await browser.newContext({
    viewport: portrait, isMobile: true, hasTouch: true, reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    await context.addCookies([{ url: base, name: "newavely-locale", value: "en" }]);
    await context.addInitScript(() => {
      Object.defineProperty(navigator, "standalone", { value: true });
      localStorage.setItem("newavely:home-widgets:demo-home", JSON.stringify({ calendar: true }));
    });
    const page = await context.newPage();
    await page.clock.setFixedTime(new Date("2027-09-15T20:00:00Z"));
    await page.goto(base + "/design-preview?view=member-home", { timeout: 60000 });
    const card = page.locator('section[aria-labelledby="home-calendar-title"]');
    const selected = card.locator('button[aria-pressed="true"]');
    await card.getByRole("button", { name: "Today" }).waitFor();
    await card.locator('time[datetime="2027-09-15"]').waitFor();
    await page.evaluate(() => document.fonts.ready);
    const settle = () => page.evaluate(() => new Promise(resolve =>
      requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(resolve)))));
    const day = card.locator('[role="group"] button').filter({ hasText: /^16$/ });
    await day.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await day.tap();
    await card.locator('time[datetime="2027-09-16"]').waitFor();
    for (const viewport of [portrait, landscape, portrait]) {
      await page.setViewportSize(viewport);
      await settle();
      assert.equal(await selected.innerText(), "16");
      // Wait for rotation and scroll anchoring to finish, without Playwright scrolling to the button.
      // Allow the browser's delayed anchoring pass before measuring the final position.
      await page.waitForTimeout(350);
      const position = await selected.evaluate(el => {
        const r = el.getBoundingClientRect();
        const hits = [r.top + 2, r.bottom - 2].map(y => document.elementFromPoint(r.x + r.width / 2, y));
        return { visible: hits.every(target => el.contains(target)), top: r.top, bottom: r.bottom,
          width: innerWidth, height: innerHeight, scroll: scrollY, hits: hits.map(target => target?.tagName) };
      });
      assert.ok(position.visible, "Calendar rotation " + JSON.stringify({ viewport, position }));
    }
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await settle();
    await page.setViewportSize(landscape);
    await settle();
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() => scrollY), 0, "An offscreen calendar must not move the page");

    // A jump to the top can happen without a touch or wheel event while the
    // calendar is still waiting for the browser's final scroll anchoring pass.
    await selected.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    await settle();
    await page.setViewportSize(portrait);
    await settle();
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
    await page.waitForTimeout(350);
    assert.equal(await page.evaluate(() => scrollY), 0, "Late rotation correction must respect a jump to the top");
    assert.equal(await selected.innerText(), "16");

    for (const width of [320, 360, 390]) {
      await page.setViewportSize({ width, height: 844 });
      for (const size of ["larger", "largest"]) {
        await page.evaluate(value => { document.documentElement.dataset.textSize = value; }, size);
        await settle();
        const overflow = await card.evaluate(el => {
          const box = el.getBoundingClientRect();
          return [...el.querySelectorAll("h2, a, button, strong")].flatMap(item => {
            const rect = item.getBoundingClientRect();
            // Measure the actual label and icons, independent of button feedback pseudo-elements.
            const range = document.createRange();
            range.selectNodeContents(item);
            const clipped = [...range.getClientRects()].some(r =>
              r.left < rect.left - 1 || r.right > rect.right + 1);
            return clipped || rect.left < box.left - 1 || rect.right > box.right + 1
              ? [{ label: item.textContent, width: rect.width, content: range.getBoundingClientRect().width }] : [];
          });
        });
        assert.deepEqual(overflow, [], width + "px " + size + " calendar text clipped");
      }
    }
    await card.getByRole("button", { name: "Next month" }).tap();
    await card.locator('time[datetime="2027-10-01"]').waitFor();
    await card.getByRole("button", { name: "Today" }).tap();
    await card.locator('time[datetime="2027-09-15"]').waitFor();
  } finally {
    await context.close();
  }
}
