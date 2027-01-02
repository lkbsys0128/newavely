import { mobileViewports } from "./mobile-viewports.mjs";

// Preserve 320px reproductions alongside the regular mobile viewport checks.
export async function checkLargeText(page, base) {
  const { standard } = mobileViewports;
  let context;
  async function open(view, width = 320, locale = "ko", size = "largest") {
    context = [view, width, locale, size].join(" ");
    await page.context().addCookies([
      { url: base, name: "newavely-locale", value: locale },
      { url: base, name: "newavely-text-size", value: size },
    ]);
    await page.setViewportSize({ width, height: standard.height });
    await page.goto(base + (view.startsWith("/") ? view : "/design-preview?view=" + view));
    await page.locator(`html[lang="${locale}"][data-text-size="${size}"] main`).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
  }

  // A parent can reduce the visible width to zero even when the page fits the viewport.
  async function check(selector, { lines, minWidth, touch = false } = {}) {
    const elements = page.locator(selector);
    await elements.first().waitFor({ state: "visible", timeout: 5000 });
    const problem = await elements.evaluateAll((nodes, options) => {
      const width = document.documentElement.clientWidth;
      if (document.documentElement.scrollWidth > width + 1) return "horizontal page overflow";
      for (const node of nodes) {
        const rect = node.getBoundingClientRect();
        if (rect.width < 1 || rect.left < -1 || rect.right > width + 1) return "outside viewport";
        if (options.touch && (rect.width < 44 || rect.height < 44)) return "small control";
        if (options.minWidth && rect.width < options.minWidth) return "narrow column";
        if (!options.lines) continue;
        const range = document.createRange();
        range.selectNodeContents(node);
        const text = range.getBoundingClientRect();
        const height = parseFloat(getComputedStyle(node).lineHeight);
        if (!text.width || text.height > height * options.lines + 1) return "unexpected wrapping";
        for (let p = node; p && p !== document.body; p = p.parentElement) {
          const parent = p.getBoundingClientRect();
          const style = getComputedStyle(p);
          if (style.overflowX !== "visible" && (text.left < parent.left - 1 || text.right > parent.right + 1)) return "clipped horizontally";
          if (style.overflowY !== "visible" && (text.top < parent.top - 1 || text.bottom > parent.bottom + 1)) return "clipped vertically";
        }
      }
    }, { lines, minWidth, touch });
    if (problem) throw new Error(context + " " + selector + " — " + problem);
  }

  async function tab(label) {
    await page.locator("main :is(.editor-section-nav, .web-bulletin-reader-nav) button")
      .filter({ hasText: label }).first().click({ timeout: 5000 });
  }

  for (const size of ["larger", "largest"]) {
    await open("members", 768, "ko", size);
    await check("#member-list tbody tr:first-child .member-name-cell strong [data-profile-name]", { lines: 1 });
    await check("#member-list tbody .table-action", { touch: true });
  }
  await open("new-family&state=graduation-draft", 768);
  await tab("통계");
  await check(".new-family-insights .mini-roster-heading", { minWidth: 240 });
  await check(".new-family-insights .mini-roster-heading span", { lines: 1 });
  const reachesNextColumn = await page.locator(".new-family-breakdown-card").evaluateAll(cards =>
    cards.some(card => card.scrollWidth > card.clientWidth + 1));
  if (reachesNextColumn) throw new Error("Newcomer statistics crowd the next column");

  await open("attendance&eventId=worship-0", 320, "en");
  await check(".combined-events .snapshot-member-row .snapshot-status", { touch: true });
  await check(".combined-events .snapshot-grid-head", { lines: 2 });
  const aligned = await page.locator(".combined-events").first().evaluate(grid => {
    const headings = [...grid.querySelectorAll(".snapshot-grid-head:not(.member-name)")];
    return headings.length === 3 && [...grid.querySelectorAll(".snapshot-member-row")].every(row =>
      [...row.querySelectorAll(".snapshot-status")].every((button, i) =>
        Math.abs(button.getBoundingClientRect().left - headings[i].getBoundingClientRect().left) <= 1));
  });
  if (!aligned) throw new Error("Attendance controls must line up with the three column headings");
  await open("attendance&eventId=worship-0&state=long-names", 320, "ko", "larger");
  await tab("멤버별");
  await check('button[class*="_summary"] > span:first-child', { minWidth: 210 });
  await tab("통계");
  await check('#attendance-stats + section p time[datetime]', { lines: 1 });

  await open("/worship/preview?cue=1&first=1&mine=host");
  const note = page.locator('li[id^="worship-"] details').filter({ hasText: "세부 진행 메모" }).first();
  await note.locator("summary").click();
  await check('li[id^="worship-"] details[open] > p', { minWidth: 210 });
  await page.setViewportSize(standard);
  await check('nav button [aria-live="polite"] small time', { lines: 1 });
  await open("pastoral", 320, "en", "larger");
  await check('div[class*="_total"] > strong', { lines: 1 });
  await check("main ol li time", { lines: 1 });
  await open("/worship/preview", standard.width, "en");
  await check("label time[datetime]", { lines: 1 });
  await open("/worship/preview?task=script&view=editor&greeting=1", 1120, "en");
  await check('[class*="_writerHeading"] p', { minWidth: 350 });
  await open("sermons&state=long");
  await check('li[class*="_entry"] [class*="_details"]', { minWidth: 210 });
  await open("/worship/preview?team=service&task=adSlides&view=editor&first=1&pending=1");
  // The loading shell also has a main. Wait for the board to hydrate before opening the song list.
  await page.locator('main h1 button[aria-controls="page-help"]:enabled').waitFor({ timeout: 5000 });
  await page.locator("#worship-song-files details > summary").click({ timeout: 5000 });
  await check('#worship-song-files li > span > strong', { lines: 2 });
  await open("bulletin-december");
  await check(".web-bulletin-worship-links strong", { lines: 2 });
  await open("group-years", standard.width, "ko", "larger");
  await check('button[class*="_candidate"] > span:nth-child(2)', { lines: 1 });
  await open("public-links&state=admin");
  await check(".resource-page h1", { lines: 2 });
  await open("calendar");
  await tab("일정 목록");
  await check('[class*="_agendaDay"] [class*="_eventCopy"]', { minWidth: 154 });
  await open("/week-preview?view=gifts");
  await check("button[data-seed] > span", { lines: 1 });
  await open("/privacy", 320, "ko", "larger");
  await check("#privacy-title > span", { lines: 3 });
  if (await page.locator("#privacy-title > span").evaluate(el => {
    const range = document.createRange();
    range.selectNodeContents(el);
    const last = [...range.getClientRects()].filter(rect => rect.width).at(-1);
    return last.width < 1.5 * parseFloat(getComputedStyle(el).fontSize);
  })) throw new Error("Isolated last character in privacy title");
}
