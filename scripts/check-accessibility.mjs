import { mobileViewports } from "./mobile-viewports.mjs";
import { waitForPreviewContent } from "./preview-readiness.mjs";
import { chromium } from "playwright-core";
import { checkLargeText } from "./check-large-text.mjs";
import { checkAnnouncementContrast, checkP4Contrast } from "./check-p4-contrast.mjs";
import { checkP5Accessibility } from "./check-p5-accessibility.mjs";
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import { appModuleLoader } from "../test/helpers/load-app-module.mjs";

const require = createRequire(import.meta.url);
const host = "127.0.0.1";
const port = "3477";
const base = "http://" + host + ":" + port;
const theme = process.argv.includes("--light") ? "light" : "dark";
const { themeKeys } = appModuleLoader()("src/lib/theme-preference.ts");

// Use the same clock as the server for date-based reports. Opt in to the
// requested theme even on the day the New Year light default takes effect.
function setAuditTheme(page) {
  return page.addInitScript(({ keys, value }) => {
    localStorage.setItem(keys.preference, value);
    localStorage.setItem(keys.override, "light");
  }, { keys: themeKeys, value: theme });
}

const allRoutes = [
  "/week-preview", "/week-preview?view=gifts", "/week-preview?day=sun", "/week-preview?day=tue", "/week-preview?day=sat", "/week-preview?view=prayer&day=mon",
  ...["home", "member-home", "profile", "member-space", "public-links", "prayer-reader",
    "prayer", "prayer-generation", "bulletin-december", "bulletin-calendar", "bulletin",
    "sermons", "attendance", "permissions", "feedback", "audit", "group-years", "members",
    "new-family", "groups", "calendar", "member-rates", "visits", "member-bulletin",
    "prayer-usage", "unregistered", "role-views", "year-practice"].map(view => "/design-preview?view=" + view),
  "/design-preview?view=pastoral", "/design-preview?view=calendar#calendar-list",
  "/design-preview?view=new-family&state=registered-assignment", "/design-preview?view=new-family&state=registered-assigned",
  "/week-preview?day=thu", "/week-preview?day=fri",
  "/worship/preview", "/worship/preview?view=shared&first=1", "/worship/preview?cue=1&first=1", "/worship/preview/announcements",
  "/worship/preview?task=script&view=editor", "/worship/preview?team=music&view=team",
];

const filter = process.argv.find(arg => arg.startsWith("--screens="));
const screens = filter?.slice("--screens=".length).split(",");
const screenGroups = {
  readiness: ["/design-preview?view=year-practice", "/design-preview?view=member-rates", "/design-preview?view=prayer-generation"],
  dates: ["/week-preview?day=sat", "/design-preview?view=pastoral", "/design-preview?view=visits", "/design-preview?view=calendar#calendar-list"],
  home: ["/design-preview?view=home", "/design-preview?view=member-home"],
  postcards: ["/design-preview?view=member-home", ...allRoutes.filter(path => path.startsWith("/week-preview"))],
  bulletin: allRoutes.filter(path => /^\/design-preview\?view=(?:member-)?bulletin/.test(path)),
  studio: ["/worship/preview/announcements"],
};
const routes = screens ? [...new Set(screens.flatMap(name => {
  if (!Object.hasOwn(screenGroups, name) || !screenGroups[name].length) throw new Error("Unknown screen group: " + name);
  return screenGroups[name];
}))] : allRoutes;

// No writing, timer, or seven-day commitment is needed for the first check.
async function checkFirstMoment(page) {
  await page.locator('button[data-postcard="prayer"]').click();
  const dialog = page.locator("main dialog[open]");
  if (await dialog.locator("textarea:visible, [data-sprout], [data-day-checked]").count()) {
    throw new Error("First activity should open without forms or a score");
  }
  await dialog.locator('[data-seed="star"]').click();
  if (await dialog.locator("[data-sprout]").count()) throw new Error("Choosing a seed must not mark today");
  await dialog.locator("[data-quick-complete]").click();
  await dialog.locator('[data-sprout="1"]').waitFor();
  if (await dialog.locator('[data-day-checked=true]').count() !== 1) throw new Error("Missing first check on the postcard");
  await dialog.locator("[data-quick-complete]").click();
  await page.locator('button[data-postcard][data-completed=true] [data-sprout="1"]').waitFor({ state: "attached" });
  await page.locator('button[data-postcard="prayer"]').click();
  await dialog.locator("[data-jump-week]").click();
  if (await dialog.locator("textarea:visible").count()) throw new Error("The week must open independently of writing");
  await dialog.locator('[data-growth="1"][data-species="star"]').waitFor();
  if (await dialog.locator("[data-growth-range], [data-seed], [data-visitor]").count()) throw new Error("Future stages must stay hidden");
  await dialog.locator("[data-next-clue]").waitFor();
  if (await page.locator('button[data-postcard] [data-growth="1"]').count() !== 1) throw new Error("Preview changed the real tree");
  if (await dialog.locator("[data-day-checked=true]").count() !== 1) throw new Error("Expected one check");
  await dialog.locator("[data-mark-topic]").click();
  await page.keyboard.press("Escape");
}

// Check the full accessible text, including any redundant short label left in the row.
async function checkSevenDates(rows, kind) {
  const lang = await rows.page().locator("html").getAttribute("lang");
  const format = new Intl.DateTimeFormat(lang, { dateStyle: "full", timeZone: "UTC" });
  if (await rows.count() !== 7) throw new Error(kind + " should contain seven dates");
  for (const [index, row] of (await rows.all()).entries()) {
    const date = await row.locator("time").getAttribute("datetime");
    const full = format.format(new Date(date));
    const current = await row.getAttribute("aria-current");
    if (current !== (index === 6 ? "date" : null)) throw new Error(kind + " has the wrong current day");
    let expected;
    if (kind === "challenge") {
      const done = await row.locator("[data-day-checked]").getAttribute("data-day-checked") === "true";
      expected = "- listitem:\n  - time: " + full + (done ? (lang === "ko" ? ", 완료" : ", Done") : "");
    } else {
      const count = await row.locator("strong").textContent();
      const unit = lang === "ko" ? "건" : count === "1" ? " request" : " requests";
      expected = "- listitem: " + full + ", " + count + unit;
    }
    const actual = await row.ariaSnapshot();
    if (actual !== expected) throw new Error(kind + " expected " + expected + " but received " + actual);
  }
}

// Saturday's fixture has six completed days and two plants, with no account calls.
async function checkPostcardChallenge(page) {
  await page.locator("button[data-postcard]").click();
  const dialog = page.locator("main dialog[open]");
  await dialog.locator("[data-practice]").click();
  await dialog.locator('input[type="text"]').fill("Separate name");
  await dialog.locator("textarea").fill("Private draft");
  await dialog.locator("[data-jump-week]").click();
  await dialog.locator("[data-back-week]").click();
  if (await dialog.locator("textarea:visible").inputValue() !== "Private draft") throw new Error("Week navigation lost a draft");
  await dialog.locator("[data-save-private]").click();
  await dialog.locator("[data-jump-week]").click();
  const history = dialog.locator("[data-growth-range]");
  if (await history.getAttribute("max") !== "3") throw new Error("Only earned stages should be browsable");
  await history.press("Home");
  await dialog.locator('[data-growth="1"]').waitFor();
  await history.press("End");
  await dialog.locator('[data-growth="3"]').waitFor();
  const checked = dialog.locator("[data-day-checked=true]");
  if (await checked.count() !== 6) throw new Error("Saving must not complete a challenge");
  const days = dialog.locator("li:has(> [data-day-checked])");
  await checkSevenDates(days, "challenge");
  const mark = dialog.locator("[data-mark-topic]");
  await mark.click();
  if (await checked.count() !== 7 || await dialog.locator("[data-plant]").count() !== 3) {
    throw new Error("Completing the week should grow one plant");
  }
  await checkSevenDates(days, "challenge");
  await mark.click();
  await mark.click();
  if (await dialog.locator("[data-plant]").count() !== 3) throw new Error("Duplicate garden award");
  await dialog.locator("[data-archive]").click();
  if (await dialog.locator("article p").textContent() !== "Private draft" ||
    (await dialog.locator("article").textContent()).includes("Separate name")) {
    throw new Error("Only the explicitly saved body belongs in the archive");
  }
}

async function checkPostcardTopics(page) {
  await page.locator('button[data-postcard="word"]').click();
  const dialog = page.locator("main dialog[open]");
  await dialog.locator("[data-practice]").click();
  const switcher = dialog.locator("[data-change-topic]");
  const draft = dialog.locator("textarea:visible");
  const minute = dialog.locator("[data-minute-toggle]:visible");
  await draft.fill("Verse draft");
  await minute.click();
  await dialog.locator("[data-minute] p").waitFor({ state: "visible" });
  const pause = await minute.textContent();
  await switcher.click();
  if (await dialog.locator("[data-topic]").count() !== 6) throw new Error("Expected six postcard topics");
  await dialog.locator('[data-topic="care"]').click();
  if (await draft.inputValue()) throw new Error("A draft crossed postcard topics");
  await draft.fill("My plan");
  await dialog.locator("[data-idea]").first().click();
  await dialog.locator("[data-apply-starter]:visible").click();
  if (!(await draft.inputValue()).startsWith("My plan\n") || await dialog.locator("[data-copy-note]:visible").count()) {
    throw new Error("Service ideas must append privately");
  }
  await switcher.click();
  await dialog.locator('[data-topic="word"]').click();
  if (await draft.inputValue() !== "Verse draft" || await minute.textContent() === pause) {
    throw new Error("Returning to a postcard should keep the draft and pause the guide");
  }
  await switcher.click();
  await page.keyboard.press("Escape");
  await dialog.locator("[data-change-topic]:focus").waitFor();
  // This audit runs with reduced motion. A draw still changes the topic immediately.
  await dialog.locator("[data-draw-topic]").click();
  if (await dialog.locator("[data-postcard-reel]").count() || await page.locator('[data-postcard="word"]').count()) {
    throw new Error("A reduced-motion draw must open another topic without animating");
  }
  await switcher.click();
  await dialog.locator('[data-topic="word"]').click();
  if (await draft.inputValue() !== "Verse draft") throw new Error("A draw lost the original draft");
}

// Exercise the reader inside a single postcard dialog using only fixtures.
// Leave it open for the same accessibility audit as the rest of the page.
async function openPrayerPostcard(page) {
  await page.locator('button[data-postcard="prayer"]').click();
  const dialog = page.locator("main dialog[open]");
  await dialog.locator("[data-practice]").click();
  const link = dialog.locator("[data-open-group-prayer]");
  const note = dialog.locator("textarea");
  await note.fill("Preview note");
  await link.click();
  await dialog.locator("article time").waitFor({ state: "visible" });
  await page.keyboard.press("Escape");
  await link.waitFor({ state: "visible" });
  if (await dialog.locator("article").count() || await note.inputValue() !== "Preview note") {
    throw new Error("Returning from group prayer must clear the request and keep the postcard draft");
  }
  await link.click();
  await dialog.locator("article time").waitFor({ state: "visible" });
}

async function checkNamedContent(page, path, issues) {
  const view = new URL(path, base).searchParams.get("view");
  if (view === "pastoral") {
    await checkSevenDates(page.locator("main ol li:has(time)"), "prayer");
    return;
  }
  if (view === "visits") {
    const tables = page.locator("main table");
    await tables.first().waitFor();
    for (const table of await tables.all()) {
      const month = await table.getAttribute("aria-label");
      const block = await table.locator("..").ariaSnapshot();
      if (!month || block.split(month).length !== 2) throw new Error("Expected one month per attendance table");
    }
    return;
  }
  if (path.endsWith("#calendar-list")) {
    const link = page.locator("#calendar-list h3 a:has(time)").first();
    await link.waitFor();
    const name = await link.locator("time").evaluate(el => new Date(el.dateTime).toLocaleDateString(
      document.documentElement.lang, { dateStyle: "full", timeZone: "UTC" }));
    const named = page.getByRole("link", { name, exact: true });
    if (!await link.and(named).count() || await link.evaluate(el =>
      !document.getElementById(el.getAttribute("aria-describedby"))?.textContent ||
      !!el.closest("section[aria-labelledby^=calendar-agenda-]"))) {
      throw new Error("Give the date link one full date and keep the action hint separate");
    }
    await link.press("Enter");
    await page.locator("#calendar-selected-date:focus").waitFor();
    await page.goBack();
    await link.waitFor();
    await settleLayout(page);
    if (!await link.and(named).evaluate(el => el === document.activeElement)) {
      throw new Error("Back should restore focus to the original date after fragment navigation");
    }
    return;
  }
  if (view === "member-home" || view === "sermons") {
    const home = view === "member-home";
    const selector = home ? "main h1 time" : "main li time";
    const dates = page.locator(selector);
    await dates.first().waitFor();
    for (const date of await dates.all()) {
      const expected = await date.evaluate((el, dateStyle) => new Date(el.dateTime).toLocaleDateString(
        document.documentElement.lang, { dateStyle, timeZone: "UTC" }), home ? "full" : "long");
      if (await date.getAttribute("aria-label") !== null || await date.ariaSnapshot() !== "- time: " + expected) {
        issues.push(["date-text", 1, selector, "Expose one localized date without an extra label"]);
      }
    }
    return;
  }
  const links = view === "public-links";
  if (!links && !["bulletin-december", "bulletin-calendar", "member-bulletin"].includes(view)) return;
  const selector = links ? "#link-list" : ".web-bulletin-standing";
  const role = links ? "region" : "img";
  const elements = page.locator(selector);
  await elements.first().waitFor({ state: "attached" });
  const count = await elements.count();
  const named = await elements.and(page.getByRole(role, { name: /\S/ })).count();
  if (!count || named !== count) {
    issues.push(["accessible-name", Math.abs(count - named) || 1, selector, "Expected a named " + role]);
  }
}

// A scrollable child or a fixed action can clip content without overflowing the document.
async function openPostcardStarter(page, theme) {
  // Keep the fixture offline. Only an explicit copy can reach this stub.
  await page.evaluate(() => {
    const copies = [];
    Object.defineProperty(navigator, "clipboard", { configurable: true, value: {
      writeText: async text => { copies.push(text); },
      copies,
    } });
  });
  await page.locator('button[data-postcard="' + theme + '"]').click();
  const dialog = page.locator("main dialog[open]");
  await dialog.locator("[data-practice]").click();
  if (theme === "greeting") await dialog.locator('input[type="text"]').fill("Name field");
  const field = dialog.locator("textarea");
  const copy = dialog.locator("[data-copy-note]");
  const apply = dialog.locator("[data-apply-starter]");
  const status = dialog.locator('[role="status"]');
  await field.pressSequentially("My draft");
  await dialog.locator("[data-starter]").first().click();
  if (await field.inputValue() !== "My draft") throw new Error("Preview replaced the draft");
  await apply.click();
  const body = await field.inputValue();
  if (!body.startsWith("My draft\n") || !body.slice("My draft\n".length).trim()) throw new Error("Starter was not appended");
  await field.press("ControlOrMeta+z");
  if (await field.inputValue() !== "My draft") throw new Error("Undo must remove only the starter");
  await field.press("ControlOrMeta+Shift+z");
  if (await field.inputValue() !== body) throw new Error("Redo must add the starter exactly once");
  await field.fill(body + "!");
  await copy.click();
  const copies = await page.evaluate(() => navigator.clipboard.copies);
  if (copies.length !== 1 || copies[0] !== body + "!") throw new Error("Expected one copy of the edited body only");

  await field.fill("");
  await dialog.locator("[data-starter]").first().click();
  await apply.click();
  await copy.click();
  await status.filter({ hasText: /\S/ }).waitFor();
  await field.press("ControlOrMeta+a");
  await field.press("Backspace");
  if (await field.inputValue() || !await copy.isDisabled() || await status.textContent()) {
    throw new Error("Deleting a starter must clear copy feedback and disable copy");
  }
  if (theme === "greeting") {
    await page.evaluate(() => {
      navigator.clipboard.writeText = () => new Promise((_, reject) => { navigator.clipboard.reject = reject; });
    });
    await field.fill("Keep my note");
    await copy.click();
    const name = dialog.locator('input[type="text"]');
    await name.focus();
    await page.evaluate(() => navigator.clipboard.reject(new Error("Clipboard unavailable")));
    await status.filter({ hasText: /\S/ }).waitFor();
    await page.keyboard.insertText("!");
    if (!await name.evaluate(el => el === document.activeElement) || await field.inputValue() !== "Keep my note") {
      throw new Error("A delayed clipboard failure must not interrupt editing another field");
    }
  }
  await dialog.locator("[data-starter]").last().click();
  await apply.waitFor({ state: "visible" });
  await page.keyboard.press("Tab");
  if (!await apply.evaluate(el => {
    const style = getComputedStyle(el);
    return el.matches(":focus-visible") && style.outlineStyle !== "none" && style.outlineColor === style.color;
  })) throw new Error("The starter focus ring must use the readable ink on the postcard");
}

async function checkLabelSpacing(page) {
  await page.setViewportSize({ width: 320, height: 720 });
  await page.context().addCookies([
    { url: base, name: "newavely-locale", value: "ko" },
    { url: base, name: "newavely-text-size", value: "largest" },
  ]);
  for (const [path, selector, inset] of [
    ["/design-preview?view=prayer-reader", ".prayer-worship-list .web-bulletin-sequence", 0],
    ["/week-preview?view=gifts", "button[data-gift] > span", 9],
    ["/worship/preview?view=shared&first=1", "main time[datetime]", 9],
  ]) {
    await page.goto(base + path);
    const labels = page.locator(selector);
    await labels.first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    const clipped = await labels.evaluateAll((nodes, padding) => nodes.filter(node => {
      const range = document.createRange();
      range.selectNodeContents(node);
      const text = range.getBoundingClientRect();
      const box = (node.closest("button") ?? node).getBoundingClientRect();
      return text.height > parseFloat(getComputedStyle(node).lineHeight) + 1 ||
        text.left < box.left + padding - 0.5 || text.right > box.right - padding + 0.5 ||
        box.left < 0 || box.right > document.documentElement.clientWidth;
    }).map(node => node.textContent), inset);
    if (clipped.length) throw new Error(path + " wrapped or crowded labels: " + clipped.join(", "));
  }
  await page.goto(base + "/design-preview?view=prayer-generation");
  const gap = await page.locator("#prayer-generation-title").evaluate(title =>
    title.getBoundingClientRect().top - title.closest("section").getBoundingClientRect().top);
  if (gap < 12) throw new Error("Prayer song heading too close to the divider");
}

async function checkLargeTextLayout(browser) {
  const page = await browser.newPage({ colorScheme: theme, reducedMotion: "reduce" });
  await setAuditTheme(page);
  await page.context().addCookies([
    { url: base, name: "newavely-locale", value: "en" },
    { url: base, name: "newavely-text-size", value: "large" },
  ]);
  await page.route("**/*", localOnly);
  try {
    for (const [width, view, selector] of [
      // A 320px window with a classic scrollbar can have just 303px of content.
      [303, "attendance&eventId=worship-0", ".combined-events .snapshot-member-name [data-profile-name]"],
      [320, "attendance&eventId=worship-0&state=long-names", ".combined-events .snapshot-member-row"],
      [320, "new-family&state=graduation-draft", ".new-family-table .member-name-cell strong"],
      [320, "new-family", ".new-family-mobile-meta"],
      [303, "visits", 'main [role="group"]:has(> table)'],
      [303, "pastoral", "main ol li time"],
      [303, "/worship/preview?cue=1&mine=host", 'nav[aria-label="My cues"] small'],
      [303, "/worship/preview", "a[data-cue-primary]"],
      [303, "/worship/preview?view=shared&first=1", "a[data-cue-primary]"],
      [320, "bulletin-december", ".web-bulletin-reader-nav[data-section-tabs] > button"],
      [320, "members&state=participation", ".member-filter-search input"],
      [320, "prayer&edit=1", ".prayer-heading.editor-toolbar"],
      [320, "bulletin&edit=1", ".web-bulletin-fields .editor-section-nav"],
      [1024, "members", "#member-list .table-wrap"],
      [1024, "attendance&eventId=worship-0", ".combined-events .snapshot-status-button"],
      [1440, "prayer-usage", ".prayer-usage-scroll"],
      [1280, "prayer-reader", ".mx-reflection-trigger"],
    ]) {
      await page.setViewportSize({ width, height: 720 });
      const path = view.startsWith("/") ? view : "/design-preview?view=" + view;
      await page.goto(base + path);
      if (view === "prayer-usage") await page.locator("#prayer-usage summary").click();
      if (view === "bulletin&edit=1") {
        await page.locator('button[aria-controls="page-help"]:enabled').waitFor();
        await page.locator(".bulletin-management summary").first().click();
        await page.getByRole("button", { name: "Create", exact: true }).click();
        await page.getByRole("button", { name: "Create web bulletin" }).click();
      }
      const elements = page.locator(selector);
      await elements.first().waitFor({ state: "visible" });
      await page.evaluate(() => document.fonts.ready);
      if (await elements.evaluateAll(nodes => nodes.some(el => el.scrollWidth > el.clientWidth + 1))) {
        throw new Error("Content clipped at " + width + "px: " + view + " " + selector);
      }
      if (view.endsWith("&state=long-names")) {
        const statuses = elements.locator(".snapshot-status");
        const validIcons = await statuses.evaluateAll(buttons => {
          const seen = new Set();
          for (const button of buttons) {
            const status = button.dataset.attendanceStatus;
            const both = button.matches(":last-child");
            if (!both && status !== "present" && status !== "absent") continue;
            let label = status === "present" ? "Present" : button.dataset.unrecorded ? "Not recorded" : "Absent";
            if (both) {
              const events = [...button.parentElement.querySelectorAll(".snapshot-status:not(:last-child)")];
              const clear = events.every(event => event.dataset.attendanceStatus === "present");
              label = clear ? "Clear both" : "Mark both";
              if (button.title !== label || button.getAttribute("aria-pressed") !== String(clear) ||
                !button.querySelector(clear ? ".lucide-undo-2" : ".lucide-check-check")) return false;
            }
            seen.add(label);
            const box = button.getBoundingClientRect();
            const icon = button.querySelector('svg[aria-hidden="true"]')?.getBoundingClientRect();
            if (!icon || button.innerText.trim() || !button.getAttribute("aria-label")?.endsWith(" " + label) ||
              icon.width < 20 || icon.height < 20 ||
              Math.abs(icon.x + icon.width / 2 - box.x - box.width / 2) > 1 ||
              Math.abs(icon.y + icon.height / 2 - box.y - box.height / 2) > 1) return false;
          }
          return seen.size === 5;
        });
        if (!validIcons) throw new Error("Center attendance icons and retain distinct accessible status labels");
        const broken = await elements.evaluateAll(rows => {
          const headers = [...document.querySelectorAll(".combined-events .snapshot-grid-head:not(.member-name)")];
          return rows.some(row => {
            const name = row.querySelector(".snapshot-member-name span");
            const note = row.querySelector(".snapshot-member-name svg");
            if (!name || !note) return true;
            const label = name.getBoundingClientRect();
            const icon = note.getBoundingClientRect();
            const controls = [...row.querySelectorAll(".snapshot-status")];
            return label.height > parseFloat(getComputedStyle(name).lineHeight) + 1 ||
              icon.left < label.right + 4 || icon.top < label.top || icon.bottom > label.bottom ||
              controls.length !== headers.length || controls.some((button, index) => {
                const box = button.getBoundingClientRect();
                return box.width < 44 || box.height < 44 || (box.top < label.bottom && box.left < icon.right) ||
                  Math.abs(box.left - headers[index].getBoundingClientRect().left) > 1;
              });
          });
        });
        if (broken) throw new Error("Keep roster notes beside names and attendance buttons under their headers");
      }
      if (view === "pastoral" && await elements.evaluateAll(days =>
        days.length !== 7 || days.some(day => day.offsetHeight > parseFloat(getComputedStyle(day).lineHeight) + 1))) {
        throw new Error("All seven prayer trend labels should stay on one line");
      }
      if (view.includes("mine=host")) {
        const clock = elements.locator("time");
        if (await clock.count() !== 1 || await clock.evaluate(el =>
          el.offsetHeight > parseFloat(getComputedStyle(el).lineHeight) + 1 || el.scrollWidth > el.clientWidth + 1)) {
          throw new Error("Keep the cue time and AM/PM together");
        }
      }
      if (view === "bulletin-december") {
        const broken = await elements.evaluateAll(tabs => tabs.some(tab => {
          const label = tab.querySelector("span");
          const rect = tab.getBoundingClientRect();
          return !label || label.offsetHeight > parseFloat(getComputedStyle(label).lineHeight) + 1 ||
            rect.height < 44 || rect.width < 44 || rect.left < 0 || rect.right > innerWidth;
        }));
        if (broken) throw new Error("Bulletin tab label split or touch target unavailable");
      }
      if (view === "members&state=participation") {
        const search = await elements.boundingBox();
        const filters = await page.locator(".member-extra-filters summary").boundingBox();
        if (!search || !filters || search.height < 44 || filters.y < search.y + search.height) {
          throw new Error("Member search needs its own row for long labels");
        }
        await page.locator(".member-extra-filters summary").click();
        const selects = page.locator("#member-filters select");
        const rows = await selects.evaluateAll(nodes => nodes.map(el => el.getBoundingClientRect().top));
        if (rows.length !== 5 || rows[0] !== rows[1] || rows[2] !== rows[3]) {
          throw new Error("Expected paired mobile filters and a participation filter");
        }
        await elements.fill("no-matching-member");
        const empty = page.locator("#member-list [role=status]");
        await empty.waitFor({ state: "visible" });
        const fits = await empty.evaluate(el => {
          const bounds = el.getBoundingClientRect();
          return bounds.left >= 0 && bounds.right <= document.documentElement.clientWidth + 1 &&
            el.scrollWidth <= el.clientWidth + 1 && Array.from(el.children).every(child =>
              child.scrollWidth <= child.clientWidth + 1 && child.scrollHeight <= child.clientHeight + 1);
        });
        if (!fits) throw new Error("Empty member search message is clipped");
        await elements.fill("");
        await page.locator("#member-list tbody tr").first().waitFor({ state: "visible" });
        await selects.last().selectOption("away");
        const selected = await selects.last().boundingBox();
        if (!selected || selected.width < 180 || selected.x + selected.width > width) {
          throw new Error("Long participation value needs room to expand");
        }
      }
      if (view === "prayer&edit=1") {
        const title = await elements.locator("h1").boundingBox();
        const close = await elements.locator(".prayer-commands button").boundingBox();
        const help = await elements.locator("h1 button").boundingBox();
        if (!title || !close || !help || title.x + title.width + 8 > close.x ||
            close.x + close.width + 8 > help.x || Math.abs(close.y - help.y) > 1) {
          throw new Error("Prayer title must reserve space for close and help");
        }
      }
      if (view === "bulletin&edit=1") {
        const tabs = elements.locator("button");
        if (await tabs.count() !== 6 || await tabs.evaluateAll(nodes => nodes.some(tab =>
          tab.offsetHeight < 44 || tab.scrollWidth > tab.clientWidth || tab.getBoundingClientRect().right > innerWidth))) {
          throw new Error("All bulletin editor sections must fit without scrolling");
        }
      }
      if (view === "prayer-reader") {
        const note = await elements.boundingBox();
        const order = await page.locator(".prayer-sharing-toggle").first().boundingBox();
        if (!note || !order || note.x < order.x + order.width || note.x + note.width > width) {
          throw new Error("Desktop prayer note is outside its gutter");
        }
      }
    }

    // Include the operations breadcrumb, owner label and bottom navigation.
    await page.setViewportSize({ width: 320, height: 568 });
    await page.goto(base + "/design-preview?view=members&state=owner");
    const search = page.locator(".member-filter-search input");
    await page.locator("#member-list tbody tr").first().waitFor();
    await page.evaluate(() => document.fonts.ready);
    await search.fill("no-matching-member");
    await search.blur();
    const notice = page.locator(".empty-table-state:visible");
    await notice.waitFor();
    const fits = await notice.evaluate(el => {
      const dock = document.querySelector(".mx-bottom").getBoundingClientRect();
      const box = el.getBoundingClientRect();
      return scrollY === 0 && box.top >= 0 && box.bottom <= dock.top - 32 &&
        box.left >= 0 && box.right <= document.documentElement.clientWidth &&
        [...el.children].every(line => line.scrollWidth <= line.clientWidth + 1 && line.scrollHeight <= line.clientHeight + 1);
    });
    if (!fits) throw new Error("Empty search must fit above the mobile landscape and navigation without scrolling");
    await search.fill("");
    await page.locator("#member-list tbody tr").first().waitFor();
    await checkLabelSpacing(page);
    await checkLargeText(page, base);
  } finally {
    await page.close();
  }
}

async function checkAnnouncementKeyboard(page) {
  // Android can resize the entire layout. Other browsers only shrink or pan the visual viewport.
  for (const [width, height, keyboardHeight] of [[320, 568, 311], [782, 363, 200], [520, 290, 196]]) {
    await page.setViewportSize({ width, height });
    await page.locator("#ads-list-title + button:visible").tap();
    const dialog = page.locator('dialog[open][data-editing]');
    const body = dialog.locator("textarea");
    await body.fill("Test notice");
    await page.setViewportSize({ width, height: height - keyboardHeight });
    await checkFieldAndSave(body);
    await page.setViewportSize({ width, height });
    const link = dialog.locator('input[type="url"]');
    await link.focus();
    try {
      await page.evaluate(remaining => {
        Object.defineProperties(window.visualViewport, {
          height: { configurable: true, value: remaining },
          offsetTop: { configurable: true, value: 64 },
        });
        window.visualViewport.dispatchEvent(new Event("resize"));
        window.visualViewport.dispatchEvent(new Event("scroll"));
      }, height - keyboardHeight);
      await checkFieldAndSave(link);
    } finally {
      await page.evaluate(() => {
        delete window.visualViewport.height;
        delete window.visualViewport.offsetTop;
        window.visualViewport.dispatchEvent(new Event("resize"));
      });
    }
    // Editing the notice creates a dirty draft. Confirm before discarding.
    let discardPrompt = false;
    page.once("dialog", async prompt => {
      discardPrompt = prompt.type() === "confirm";
      await prompt.accept();
    });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    if (!discardPrompt) throw new Error("Discarding typed announcement text must require confirmation");
  }
}

async function checkFieldAndSave(field) {
  await field.page().waitForFunction(input => {
    const save = input.closest("dialog").querySelector("button[form]");
    const area = input.form.parentElement.getBoundingClientRect();
    const viewport = window.visualViewport;
    const r = input.getBoundingClientRect();
    return document.activeElement === input && r.top >= area.top - 1 && r.bottom <= area.bottom + 1 &&
      [input, save].every(el => {
        const box = el.getBoundingClientRect();
        return box.top >= viewport.offsetTop && box.bottom <= viewport.offsetTop + viewport.height &&
          box.left >= 0 && box.right <= innerWidth && box.height >= 44 &&
          el.contains(document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2));
      });
  }, await field.elementHandle(), { timeout: 3000 }).catch(error => {
    throw new Error("Keyboard obscures announcement field or save button: " + field, { cause: error });
  });
}

// Read geometry after Chrome has applied the viewport and responsive styles.
async function settleLayout(page) {
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function checkOrderRotation(page, client) {
  await page.setViewportSize(mobileViewports.standard);
  await page.locator('[aria-labelledby="ads-phase-start"] button[aria-haspopup="dialog"]').tap();
  const dialog = page.locator("dialog[open][data-ordering]");
  const rows = dialog.locator("li");
  const save = dialog.getByRole("button", { name: "순서 저장" });
  await rows.first().locator("button").last().tap();
  const moved = await rows.first().innerText();

  // Keep the same open dialog and unsaved order through repeated rotations.
  for (const [width, height, top, bottom, side] of [
    [390, 844, 47, 34, 0], [844, 390, 0, 21, 47], [320, 568, 0, 0, 0],
    [600, 290, 0, 21, 44], [393, 751, 0, 0, 0], [782, 363, 0, 21, 44],
  ]) {
    await page.setViewportSize({ width, height });
    await client.send("Emulation.setSafeAreaInsetsOverride", { insets: { top, bottom, left: side, right: side } });
    await settleLayout(page);
    await rows.last().evaluate(el => el.scrollIntoView({ block: "nearest", behavior: "instant" }));
    const fits = await dialog.evaluate((el, edges) => {
      const bounds = el.getBoundingClientRect();
      if (bounds.top < edges.top - 0.5 || bounds.bottom > innerHeight - edges.bottom + 0.5 ||
          bounds.left < edges.side - 0.5 || bounds.right > innerWidth - edges.side + 0.5) return false;
      const body = el.querySelector("ol").parentElement;
      const list = body.getBoundingClientRect();
      const last = body.querySelector("li:last-child").getBoundingClientRect();
      const controls = el.querySelectorAll(":scope > header button, :scope > div:last-child button");
      return list.height >= 120 && body.scrollWidth <= body.clientWidth &&
        last.bottom <= list.bottom + 1 && list.bottom - last.bottom < 16 &&
        [...controls].every(button => {
          const r = button.getBoundingClientRect();
          return r.height >= 44 && r.top >= edges.top && r.bottom <= innerHeight - edges.bottom &&
            r.left >= edges.side && r.right <= innerWidth - edges.side &&
            (r.bottom <= list.top || r.top >= list.bottom) &&
            [r.top + 2, r.bottom - 2].every(y => button.contains(document.elementFromPoint(r.left + r.width / 2, y)));
        });
    }, { top, bottom, side });
    if (!fits || await save.isDisabled() || await rows.first().innerText() !== moved) {
      throw new Error("Announcement order layout or draft lost at " + width + "x" + height);
    }
  }
  // P5: an edited order must survive cancelling the discard confirmation.
  let prompts = 0;
  page.once("dialog", async prompt => {
    if (prompt.type() === "confirm") prompts++;
    await prompt.dismiss();
  });
  await page.keyboard.press("Escape");
  if (prompts !== 1 || !await dialog.isVisible() || await rows.first().innerText() !== moved) {
    throw new Error("Cancelling discard must keep the edited announcement order");
  }
  page.once("dialog", async prompt => {
    if (prompt.type() === "confirm") prompts++;
    await prompt.accept();
  });
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  if (prompts !== 2) throw new Error("Discarding an edited order must require confirmation");
  await client.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
}

async function checkMobileActions(browser) {
  const page = await browser.newPage({ colorScheme: theme, reducedMotion: "reduce", hasTouch: true });
  await setAuditTheme(page);
  await page.route("**/*", localOnly);
  await page.context().addCookies([{ url: base, name: "newavely-locale", value: "ko" }]);
  const errors = [];
  page.on("pageerror", error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  const client = await page.context().newCDPSession(page);
  async function checkTarget(target, label, inset = 0) {
    await target.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
    const reachable = await target.evaluate((el, edge) => {
      const r = el.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44 && r.x >= edge && r.right <= innerWidth - edge + 0.5 &&
        el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }, inset);
    if (!reachable) throw new Error("Target obscured, too small or outside safe area: " + label);
  }
  async function checkHelp(view, inset = 0) {
    const help = page.locator('button[aria-controls="page-help"]:visible:enabled');
    await checkTarget(help, view + " help", inset);
    const aligned = await help.evaluate(button => {
      const heading = button.matches("main h1 + button") ? button.previousElementSibling : button.closest("main h1");
      if (!heading || button.textContent.trim() || !button.getAttribute("aria-label")) return false;
      const row = heading.closest("[data-help-row], .collection-heading, .topbar, .reader-title-bar, .prayer-heading")
        ?? heading.closest("header") ?? heading;
      const icon = button.getBoundingClientRect();
      const title = heading.getBoundingClientRect();
      return Math.abs(icon.right - row.getBoundingClientRect().right) <= 1 &&
        Math.abs(icon.top + icon.height / 2 - title.top - title.height / 2) <= 1;
    });
    if (!aligned) throw new Error("Help must be at the right end of the title row: " + view);
    return help;
  }
  try {
    const { compact, standard, wide } = mobileViewports;
    const sideways = ({ width, height }) => ({ width: height, height: width });
    for (const [viewport, view, inset = 0] of [
      [compact, "bulletin-december&edit=1"],
      [compact, "prayer-reader&edit=1&state=admin"],
      [compact, "attendance&eventId=worship-0"],
      [standard, "group-years&state=leaders"],
      [standard, "group-years&state=board"],
      [wide, "member-home"],
      [compact, "member-home"],
      [compact, "public-links"],
      [standard, "public-links"],
      [wide, "public-links"],
      [sideways(compact), "public-links", 44],
      [sideways(standard), "public-links", 47],
      [sideways(standard), "member-home", 47],
      [sideways(standard), "audit", 47],
      [sideways(wide), "calendar", 59],
      [sideways(wide), "audit", 59],
      [sideways(standard), "prayer-reader&edit=1&state=admin"],
    ]) {
      await page.setViewportSize(viewport);
      await client.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: inset, right: inset } });
      const url = base + "/design-preview?view=" + view;
      // Reload at the narrower width so the heading and dialog hydrate again.
      if (page.url() === url) await page.reload();
      else await page.goto(url);
      await page.evaluate(() => document.fonts.ready);
      const help = await checkHelp(view, inset);
      await help.tap();
      await page.locator("#page-help:modal").waitFor().catch(error => {
        throw new Error("Help did not open on " + view, { cause: error });
      });
      const close = page.locator("#page-help header button");
      await checkTarget(close, view + " close", inset);
      if (viewport.width > viewport.height) await close.tap();
      else await page.keyboard.press("Escape");
      await page.locator("#page-help").waitFor({ state: "hidden" });
      // Closing help restores the bottom navigation and its reserved space.
      await settleLayout(page);
      if (view === "public-links") {
        const trigger = page.locator(".resource-copy").nth(1);
        await checkTarget(trigger, "share link", inset);
        await trigger.tap();
        const sheet = page.locator(".prayer-share-dialog:modal");
        await sheet.waitFor();
        await checkTarget(sheet.getByRole("button", { name: "링크 복사" }), "copy shared link", inset);
        const linkField = sheet.getByRole("textbox", { name: "공유 링크" });
        await checkTarget(linkField, "manual share link", inset);
        if (!await linkField.evaluate(el => el.readOnly && el.value.startsWith("https://"))) throw new Error("Share link must be visible and read-only");
        if (await sheet.getByRole("button", { name: "텍스트 복사" }).count()) throw new Error("Link has no copyable text");
        await page.keyboard.press("Escape");
        await sheet.waitFor({ state: "hidden" });
      }
      if (view === "audit") await checkTarget(page.getByRole("button", { name: "다음", exact: true }), "next audit page");
      if (view.startsWith("bulletin")) {
        await page.locator(".bulletin-management summary").first().tap();
        const last = page.locator(".web-bulletin-reader-nav > button").last();
        await checkTarget(last, "bulletin last tab");
        await last.tap();
        if (await last.getAttribute("aria-pressed") !== "true") throw new Error("Bulletin tab did not open");
      }
      if (view.startsWith("group-years") || view.startsWith("prayer-reader")) {
        const bar = page.locator(".editor-save-bar:visible, .mx-note-trigger:visible");
        const count = view.startsWith("group-years") ? 1 : 2;
        if (await bar.count() !== count) throw new Error("Missing mobile actions: " + view);
        for (const action of await bar.all()) {
          if (await action.evaluate(el => ["sticky", "fixed"].includes(getComputedStyle(el).position))) {
            throw new Error("Action covers reading area: " + view);
          }
          await checkTarget(view.startsWith("group-years") ? action.locator("button").first() : action, view);
        }
      }
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    const desktopHelp = await checkHelp("desktop");
    await desktopHelp.focus();
    await page.keyboard.press("Enter");
    await page.locator("#page-help:modal").waitFor();
    await page.keyboard.press("Escape");
    if (!await desktopHelp.evaluate(button => document.activeElement === button)) throw new Error("Help lost focus on close");

    await client.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
    await page.goto(base + "/worship/preview/announcements");
    await page.locator("#ads-phase-end:visible").waitFor();
    await page.evaluate(() => document.fonts.ready);
    await checkOrderRotation(page, client);
    for (const viewport of [...Object.values(mobileViewports), { width: 568, height: 320 }]) {
      const { width } = viewport;
      await page.setViewportSize(viewport);
      for (const trigger of ["#ads-list-title + button", 'section[aria-labelledby="ads-phase-end"] li > button']) {
        await page.locator(trigger + ":visible").tap();
        const dialog = page.locator('dialog[open][aria-labelledby="ads-dialog-title"]');
        const phase = dialog.locator("fieldset select");
        await phase.waitFor();
        await settleLayout(page);
        // The footer must stay reachable without covering the scrolling fields.
        const save = dialog.locator('button[type="submit"][form]');
        const top = await save.evaluate(el => el.getBoundingClientRect().top);
        const separated = await save.evaluate(button => {
          const body = button.form?.parentElement;
          return body && body.scrollWidth <= body.clientWidth &&
            body.getBoundingClientRect().bottom <= button.parentElement.getBoundingClientRect().top;
        });
        if (!separated) throw new Error("No separate scrolling area for announcement fields at " + width);
        for (const field of [dialog.locator("fieldset input").first(), phase, dialog.locator("select").last(), dialog.locator("fieldset label:has(input[type=checkbox])").last()]) {
          await checkTarget(field, "announcement field");
          const fixed = await save.evaluate((el, y) => {
            const rect = el.getBoundingClientRect();
            return Math.abs(rect.top - y) < 1 && rect.bottom <= innerHeight &&
              el.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
          }, top);
          if (!fixed) throw new Error("Announcement actions obscure fields at " + width);
        }
        await page.keyboard.press("Escape");
        await dialog.waitFor({ state: "hidden" });
      }
    }
    await checkAnnouncementKeyboard(page);
    if (errors.length) throw new Error(errors.join("\n"));
  } finally {
    await page.close();
  }
}

function localOnly(route) {
  return new URL(route.request().url()).origin === base ? route.continue() : route.abort();
}

// Preview fixtures are deliberately unavailable in production. Never fall back to a deployed site.
const server = spawn(process.execPath, [require.resolve("next/dist/bin/next"), "dev", "--hostname", host, "--port", port], {
  env: { ...process.env, NEXT_TELEMETRY_DISABLED: "1" },
  stdio: ["ignore", "pipe", "inherit"],
});
function waitForServer() {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("Preview startup timed out")), 60000);
    const lines = createInterface({ input: server.stdout });
    server.once("error", error => {
      clearTimeout(timer);
      reject(error);
    });
    server.once("exit", code => {
      clearTimeout(timer);
      reject(new Error("Preview exited before startup: " + code));
    });
    lines.on("line", line => {
      if (line.includes("Ready in")) {
        clearTimeout(timer);
        resolve();
      }
    });
  });
}

let browser;
let errors = 0;
let manual = 0;
try {
  await waitForServer();
  browser = await chromium.launch({ channel: "chrome" });
  for (const [viewport, lang] of [[mobileViewports.standard, "ko"], [{ width: 1440, height: 900 }, "en"]]) {
    const page = await browser.newPage({ viewport, colorScheme: theme, reducedMotion: "reduce" });
    await page.context().addCookies([{ url: base, name: "newavely-locale", value: lang }]);
    await setAuditTheme(page);
    await page.route("**/*", localOnly);
    for (const path of routes) {
      const label = viewport.width + "×" + viewport.height + " " + lang + " " + path;
      const response = await page.goto(base + path, { waitUntil: "domcontentloaded", timeout: 60000 });
      if (!response?.ok() || page.url() !== base + path) throw new Error("Fixture not available: " + label);
      await waitForPreviewContent(page, path);
      await page.locator('html[data-theme="' + theme + '"]').waitFor({ state: "attached" });
      if (path === "/worship/preview" || path === "/worship/preview?view=shared&first=1") {
        const cue = page.locator("a[data-cue-primary]");
        await cue.waitFor({ state: "visible" });
        const aligned = await cue.evaluate(link => {
          const heading = link.closest("main").querySelector("h1");
          const rect = link.getBoundingClientRect(), title = heading.getBoundingClientRect();
          return rect.height >= 44 && Math.abs(rect.left - title.left) <= 2 &&
            rect.right <= document.documentElement.clientWidth + 1 &&
            link.scrollWidth <= link.clientWidth + 1 &&
            getComputedStyle(link).backgroundColor !== "rgba(0, 0, 0, 0)" &&
            new URL(link.href).searchParams.get("cue") === "1";
        });
        if (!aligned) throw new Error("Cue sheet must be a visible, aligned primary link with a 44px target");
        await page.keyboard.press("Tab");
        await cue.focus();
        if (!await cue.evaluate(link => getComputedStyle(link).outlineStyle !== "none")) {
          throw new Error("Cue sheet must retain visible keyboard focus");
        }
        await cue.blur();
      }
      if (path.startsWith("/design-preview?view=new-family&state=registered-")) {
        await page.locator(".new-family-open-applicant").first().click();
        const card = page.locator(".new-family-management-modal .new-family-conversion-form");
        await card.waitFor({ state: "visible" });
        const button = card.getByRole("button", { name: lang === "en" ? "Assign group" : "순 배정", exact: true });
        const select = card.locator('select[name="groupId"]');
        if (path.endsWith("registered-assignment")) {
          if (!await button.isEnabled() || !await select.isVisible() || await select.getAttribute("required") === null) {
            throw new Error("Registered newcomer must have an enabled, required first-assignment form");
          }
          if (await select.locator("option").count() < 2) throw new Error("Missing group choices");
          await select.selectOption({ index: 1 });
          if (!await select.inputValue()) throw new Error("Group selection did not work");
        } else if (await button.count() || await select.count()) {
          throw new Error("An already assigned newcomer must not have a first-assignment form");
        }
      }
      if (path === "/week-preview?day=sat") await checkPostcardChallenge(page);
      if (path === "/week-preview?day=tue") await checkPostcardTopics(page);
      if (path === "/week-preview?day=thu") await openPostcardStarter(page, "greeting");
      if (path === "/week-preview?day=fri") await openPostcardStarter(page, "thanks");
      await page.evaluate(() => document.fonts.ready);
      if (path === "/week-preview?day=sun") {
        await checkFirstMoment(page);
        await openPrayerPostcard(page);
      }
      await page.addScriptTag({ path: require.resolve("axe-core/axe.min.js") });
      // Let layout start any theme transitions before collecting active animations.
      await settleLayout(page);
      const result = await page.evaluate(async () => {
        // Cold loads can still be transitioning from the initial theme after fonts are ready.
        // Wait only for short, active colour transitions, never polling or retrying a failed audit.
        const colors = document.getAnimations().filter(animation =>
          animation instanceof CSSTransition && animation.playState === "running" &&
          ["color", "background-color"].includes(animation.transitionProperty) &&
          animation.effect?.getComputedTiming().endTime <= 1000);
        await Promise.allSettled(colors.map(animation => animation.finished));
        const { violations, incomplete } = await window.axe.run({ exclude: ["nextjs-portal"] }, {
          runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"] },
        });
        // Pseudo-elements can escape axe's color-contrast rule. Match the tested muted token.
        const probe = document.createElement("span");
        probe.style.color = "var(--muted)";
        document.body.append(probe);
        const muted = getComputedStyle(probe).color;
        probe.remove();
        const faded = [...document.querySelectorAll("main :is(input, textarea)[placeholder]:enabled")].filter(field => {
          if (!field.placeholder || !field.getClientRects().length) return false;
          const style = getComputedStyle(field, "::placeholder");
          return style.opacity !== "1" || style.color !== muted;
        });
        // Closed native dialogs are hidden from axe until opened. Check ID references in the DOM.
        const issues = violations.map(v => [v.id, v.nodes.length, v.nodes[0].target.join(" "), v.nodes[0].failureSummary]);
        for (const trigger of document.querySelectorAll('button[aria-haspopup="dialog"][aria-controls]')) {
          const id = trigger.getAttribute("aria-controls");
          const targets = document.querySelectorAll('[id="' + CSS.escape(id) + '"]');
          if (targets.length !== 1 || !targets[0].matches('dialog, [role="dialog"]')) {
            issues.push(["dialog-reference", 1, id, "Expected a unique dialog for aria-controls"]);
          }
        }
        return {
          issues,
          faded: faded.length,
          manual: incomplete.map(v => [v.id, v.nodes.map(node => node.target.join(" "))]),
          overflow: document.documentElement.scrollWidth > innerWidth + 1,
        };
      });
      await checkNamedContent(page, path, result.issues);
      if (result.faded) result.issues.push(["placeholder", result.faded, "::placeholder", "Use opaque muted text"]);
      if (result.overflow) result.issues.push(["horizontal-overflow", 1, "html", "Content wider than viewport"]);
      // Reuse the loaded screen for both edges of the mobile range.
      if (viewport === mobileViewports.standard) {
        for (const size of [mobileViewports.compact, mobileViewports.wide]) {
          await page.setViewportSize(size);
          await settleLayout(page);
          if (await page.evaluate(() => document.documentElement.scrollWidth > innerWidth + 1)) {
            result.issues.push(["horizontal-overflow", 1, "html", "Content wider than " + size.width + "×" + size.height]);
          }
        }
        await page.setViewportSize(viewport);
      }
      for (const [rule, targets] of result.manual) {
        manual += targets.length;
        console.log("Review:", label, rule, targets.join(", "));
      }
      for (const [rule, count, selector, message] of result.issues) {
        errors += count;
        console.error(label, rule, count, selector, message.replace(/\s+/g, " "));
      }
      if (screens?.includes("home") && path === "/design-preview?view=member-home") {
        await checkAnnouncementContrast(page, theme);
      }
    }
    await page.close();
  }
  if (!screens) {
    await checkMobileActions(browser);
    await checkLargeTextLayout(browser);
    await checkP4Contrast(browser, { base, themeKeys, localOnly });
    await checkP5Accessibility(browser, { base, localOnly });
  }
} finally {
  server.kill();
  await browser?.close();
}
console.log("Accessibility:", routes.length * 2, "renders;", errors, "violations;", manual, "manual checks.");
if (errors) process.exitCode = 1;
