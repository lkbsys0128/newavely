import { mobileViewports } from "./mobile-viewports.mjs";
import assert from "node:assert/strict";

// Use a rendered background sample for photos and pseudo-elements.
async function colors(locator, background) {
  await locator.waitFor({ state: "visible" });
  return locator.evaluate(async (el, png) => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 1;
    const paint = canvas.getContext("2d", { willReadFrequently: true });
    const color = css => {
      paint.clearRect(0, 0, 1, 1);
      paint.fillStyle = "transparent";
      paint.fillStyle = css;
      paint.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = paint.getImageData(0, 0, 1, 1).data;
      return [r, g, b, a / 255];
    };
    const over = (fg, bg) => fg.slice(0, 3).map((v, i) => v * fg[3] + bg[i] * (1 - fg[3]));
    const surface = element => {
      const layers = [];
      for (let node = element; node; node = node.parentElement) {
        const c = color(getComputedStyle(node).backgroundColor);
        layers.push(c);
        if (c[3] === 1) break;
      }
      return layers.reverse().reduce((bg, fg) => over(fg, bg), [255, 255, 255]);
    };
    const luminance = rgb => rgb.slice(0, 3).reduce((sum, value, i) => {
      const c = value / 255;
      return sum + [0.2126, 0.7152, 0.0722][i] * (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
    }, 0);
    const ratio = (a, b) => {
      const x = luminance(a), y = luminance(b);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    const style = getComputedStyle(el), outside = surface(el.parentElement);
    let bg = surface(el);
    if (png) {
      const image = new Image();
      image.src = "data:image/png;base64," + png;
      await image.decode();
      // The top of the text box is the lightest point of the banner fade.
      paint.drawImage(image, Math.floor(image.width / 2), 1, 1, 1, 0, 0, 1, 1);
      bg = Array.from(paint.getImageData(0, 0, 1, 1).data).slice(0, 3);
    }
    const border = color(style.borderTopColor), outline = color(style.outlineColor);
    return {
      text: ratio(over(color(style.color), bg), bg),
      boundary: Math.max(ratio(bg, outside),
        style.borderTopStyle === "none" || parseFloat(style.borderTopWidth) === 0 ? 0 :
          Math.min(ratio(over(border, outside), outside), ratio(over(border, bg), bg))),
      outline: ratio(over(outline, outside), outside),
      outlineWidth: parseFloat(style.outlineWidth), outlineStyle: style.outlineStyle,
      focusVisible: el.matches(":focus-visible"), insideFocus: el.matches(":focus-within"),
    };
  }, background);
}

export async function checkAnnouncementContrast(page, theme) {
  const lead = page.locator('main [class*="weekly-wave"][class*="__lead"]').first();
  await lead.waitFor();
  // A white photo exercises the worst case even when the seasonal artwork changes.
  await lead.locator("img").evaluate(img => {
    img.style.visibility = "hidden";
    img.parentElement.style.background = "white";
  });
  for (const size of ["default", "larger", "largest"]) {
    await page.evaluate(value => { document.documentElement.dataset.textSize = value; }, size);
    for (const selector of ["time", "strong"]) {
      const text = lead.locator(selector);
      await text.evaluate(el => { el.style.webkitTextFillColor = "transparent"; });
      const png = await text.screenshot({ animations: "disabled" });
      const result = await colors(text, png.toString("base64"));
      assert.ok(result.text >= 4.5, `${theme} banner ${size} ${selector}: ${result.text.toFixed(2)}:1`);
    }
  }
}

async function checkNewcomerContrast(page, theme) {
  // P13 separates course completion from member linkage; the pill text remains stable while its state class changes.
  const sample = page.locator(".new-family-status:visible").filter({ hasText: /^(수료\/등록|Completed)$/ }).first();
  let previous = "completed";
  for (const hover of [false, true]) {
    if (hover) await sample.hover();
    else await page.mouse.move(0, 0);
    // Keep the real table row and its hover surface, varying only the status.
    for (const state of ["completed", "contacted", "week_1", "week_2", "week_3", "new", "archived"]) {
      assert.ok(await sample.evaluate((el, [from, to]) => el.classList.replace(from, to), [previous, state]));
      previous = state;
      await textContrast(sample, `${theme} newcomer ${state} hover=${hover}`);
    }
  }
}

async function textContrast(locator, description, min = 4.5) {
  const result = await colors(locator);
  assert.ok(result.text >= min, description + ": " + result.text.toFixed(2) + ":1");
}

async function fieldContrast(locator, description) {
  const result = await colors(locator);
  assert.ok(result.text >= 4.5 && result.boundary >= 3,
    description + ": text " + result.text.toFixed(2) + ", boundary " + result.boundary.toFixed(2));
}

async function focusContrast(page, locator, description, wrapper = locator) {
  await page.keyboard.press("Tab");
  await locator.focus();
  assert.ok(await locator.evaluate(el => el.matches(":focus-visible")), description + " keyboard focus");
  const result = await colors(wrapper);
  assert.ok(result.insideFocus && result.outlineStyle !== "none" && result.outlineWidth >= 2 && result.outline >= 3,
    description + " focus outline: " + JSON.stringify(result));
}

async function contrastPage(browser, options, theme, forcedColors = "none") {
  const { base, themeKeys, localOnly } = options;
  const context = await browser.newContext({
    viewport: theme === "dark" ? mobileViewports.compact : mobileViewports.standard,
    colorScheme: theme, forcedColors, reducedMotion: "reduce", serviceWorkers: "block",
  });
  const locale = theme === "dark" ? "en" : "ko";
  await context.addCookies([
    { url: base, name: "newavely-locale", value: locale },
    { url: base, name: "newavely-text-size", value: theme === "dark" ? "large" : "default" },
  ]);
  await context.addInitScript(({ keys, value }) => {
    localStorage.setItem(keys.preference, value);
    localStorage.setItem(keys.override, "light");
  }, { keys: themeKeys, value: theme });
  await context.route("**/*", localOnly);
  const page = await context.newPage();
  page.setDefaultNavigationTimeout(90000);
  const visible = selector => page.locator(selector).filter({ visible: true });
  const open = async (path, selector) => {
    const response = await page.goto(base + path);
    assert.ok(response?.ok(), path);
    await page.locator('html[data-theme="' + theme + '"] main').first().waitFor();
    await visible(selector).first().waitFor();
    await page.evaluate(() => document.fonts.ready);
  };
  return { context, page, open, visible };
}

export async function checkP4Contrast(browser, options) {
  for (const theme of ["dark", "light"]) {
    const { context, page, open, visible } = await contrastPage(browser, options, theme);
    try {
      await open("/design-preview?view=members&state=participation", "#member-filters .member-extra-filters > summary");
      const filter = visible("#member-filters .member-extra-filters > summary");
      await textContrast(filter, theme + " member filter");
      await filter.click();
      const search = visible("#member-filters input[type=search]").first();
      const filterSelect = visible("#member-filters .filter-grid select:visible").first();
      await fieldContrast(search, theme + " member search");
      await fieldContrast(filterSelect, theme + " member select");
      await focusContrast(page, search, theme + " member search");
      // Verify the shared fallback even when a surface is outside the editorial shell.
      await page.evaluate(() => {
        const button = document.createElement("button");
        button.id = "p4-focus-probe";
        button.textContent = "Focus";
        document.body.append(button);
      });
      const probe = visible("#p4-focus-probe");
      await focusContrast(page, probe, theme + " shared focus fallback");
      await probe.evaluate(el => el.remove());

      const permissionRequest = theme === "dark" ? 'button[aria-label^="Request access"]:visible' : 'button[aria-label^="권한 요청"]:visible';
      await open("/design-preview?view=permissions&state=member", permissionRequest);
      const request = visible(permissionRequest).first();
      await textContrast(request, theme + " permission request");
      await focusContrast(page, request, theme + " permission request");

      await open("/design-preview?view=new-family", "[data-stage][aria-pressed=true]");
      await textContrast(visible("[data-stage][aria-pressed=true]").first(), theme + " selected newcomer stage");

      await open("/design-preview?view=new-family&state=registered-assignment", ".new-family-status.completed");
      await checkNewcomerContrast(page, theme);
      await textContrast(visible(".new-family-registration-note").first(), theme + " linked newcomer");
      await open("/design-preview?view=new-family&state=completed-unlinked", ".new-family-registration-note");
      await textContrast(visible(".new-family-registration-note").first(), theme + " unlinked newcomer");

      await open("/design-preview?view=member-home", "main h1");
      await checkAnnouncementContrast(page, theme);

      const feedbackFilter = '[class*="feedback-workspace"][class$="filters"] button[aria-pressed=true]';
      await open("/design-preview?view=feedback", feedbackFilter);
      await textContrast(visible(feedbackFilter).first(), theme + " selected feedback filter");

      const attendanceLink = 'a[href*="/attendance?groupId="]:visible';
      await open("/design-preview?view=groups#group-detail", attendanceLink);
      await textContrast(visible(attendanceLink).first(), theme + " group attendance link");

      await open("/design-preview?view=member-space&edit=notes", ".mx-note-history-filters button");
      await textContrast(visible(".mx-note-history-filters button[aria-pressed=true]"), theme + " selected note filter");

      const date = '[class*="calendar-workspace"][class$="dates"] button[aria-pressed=true]';
      await open("/design-preview?view=calendar&state=member", date);
      const selected = visible(date);
      await textContrast(selected.locator("span").first(), theme + " selected date");
      await focusContrast(page, selected, theme + " date");

      await open("/design-preview?view=prayer-generation", ".prayer-generation-song-row > label input");
      const song = visible(".prayer-generation-song-row > label input").first();
      await fieldContrast(song, theme + " prayer song field");
      await focusContrast(page, song, theme + " prayer song field");
      const archive = visible(".prayer-generation-song-row > button").first();
      await textContrast(archive, theme + " archive icon", 3);

      await open("/worship/preview?task=script&view=editor&greeting=1", "main h1");
      await page.getByRole("button", { name: /^(대본 수정하기|대본 편집|Edit script)$/ }).first().click();
      const textarea = visible('[class*="scriptBody"] textarea:visible').first();
      await fieldContrast(textarea, theme + " host script editor");
      await focusContrast(page, textarea, theme + " host script editor");

      await open("/worship/preview?team=music&view=team", "#worship-music-heading");
      await page.getByRole("button", { name: /콘티 다시 편집|Edit confirmed setlist/ }).first().click();
      const response = page.getByRole("combobox", { name: /결단 찬양|Song of Response/i }).first();
      await textContrast(response, theme + " response song selector");
      await page.getByRole("button", { name: /지난 콘티에서 곡 찾기|Find songs from past setlists/ }).click();
      const archiveSearch = visible('[class*="worship-archive-picker"][class$="search"] input');
      const searchWrap = visible('[class*="worship-archive-picker"][class$="search"]');
      await textContrast(archiveSearch, theme + " worship archive search text");
      await fieldContrast(searchWrap, theme + " worship archive search boundary");
      await focusContrast(page, archiveSearch, theme + " worship archive search", searchWrap);
    } finally {
      await context.close();
    }
  }

  // The dark selector has higher specificity than the standard select style.
  // In forced-colors mode the native arrow must supersede the painted SVG.
  const { context, open, visible } = await contrastPage(browser, options, "dark", "active");
  try {
    await open("/design-preview?view=members&state=participation", "#member-filters .member-extra-filters > summary");
    await visible("#member-filters .member-extra-filters > summary").click();
    const select = visible("#member-filters .filter-grid select:visible").first();
    await select.waitFor();
    assert.ok(await select.evaluate(el => {
      const style = getComputedStyle(el);
      return matchMedia("(forced-colors: active)").matches && style.appearance !== "none" && style.backgroundImage === "none";
    }), "Forced-colors keeps the native select chevron in dark mode");
  } finally {
    await context.close();
  }
  console.log("P4 contrast: keyboard outlines, field boundaries, selected text and native high-contrast select passed");
}
