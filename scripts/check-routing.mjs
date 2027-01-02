import { checkHomeCalendarLayout } from "./check-home-calendar-layout.mjs";
import { checkPageReturn } from "./check-page-return.mjs";
import { checkRecordsReturn } from "./check-records-return.mjs";
import { checkMobileHelp } from "./check-mobile-help.mjs";
import { checkMobilePngProof } from "./check-mobile-png-proof.mjs";
import { checkMobilePngUpload } from "./check-mobile-png-upload.mjs";
import { mobileViewports } from "./mobile-viewports.mjs";
import { checkColdPhoto, checkMediaLoading } from "./check-media-loading.mjs";
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { chromium } from "playwright-core";
import { checkLegacyPwa } from "./check-legacy-pwa.mjs";
import { checkP3CompactTargets } from "./check-p3-compact-targets.mjs";
import { checkP9MobileLayout } from "./check-p9-mobile-layout.mjs";
import { checkProfileNames } from "./check-profile-names.mjs";
import { base, withRoutingServer } from "./routing-server.mjs";
import { publicPages, spacePages, gatedPages, redirects, notFoundPages } from "./routing-cases.mjs";

const guest = ".mx-cover-guest #sign-in";
const dialog = "dialog.mx-notes[open]";
const tabs = ".web-bulletin-reader-nav button";
const bulletin = "/bulletin?date=2026-12-27";

async function at(page, path, selector) {
  await page.waitForURL(base + path);
  await page.locator(selector).first().waitFor();
  assert.equal(page.url(), base + path);
}

async function visit(page, path, selector, destination = path) {
  const response = await page.goto(base + path);
  assert.equal(response.status(), 200, path);
  await at(page, destination, selector);
  assert.equal(await page.locator(".next-error-h1, main .error-message[role=alert]").count(), 0, path);
}

async function atBulletin(page, hash, selector) {
  await page.waitForURL(url => url.origin === base &&
    (url.pathname === "/bulletin" || url.pathname === "/bulletin/public") && url.hash === hash);
  await page.locator(selector).first().waitFor();
}

async function checkDestinations(page) {
  for (const [path, selector] of Object.entries(publicPages)) {
    if (path === "/bulletin") {
      // The dev fixture can render the live route without executing middleware.
      // The separate public route is still visited directly below.
      assert.equal((await page.goto(base + path)).status(), 200);
      await atBulletin(page, "", selector);
    } else await visit(page, path, selector);
  }
  for (const path of spacePages) await visit(page, path, "main .mx-login");
  for (const path of gatedPages) await visit(page, path, guest);
  for (const [path, destination] of Object.entries(redirects)) await visit(page, path, guest, destination);
  await visit(page, "/prayer/request", "main h1", "/prayer-request");
  for (const path of notFoundPages) {
    const response = await page.goto(base + path);
    // A streamed App Router 404 may have already sent HTTP 200.
    assert.ok([200, 404].includes(response.status()), path);
    await at(page, path, ".next-error-h1");
    assert.equal(await page.locator(".next-error-h1").textContent(), "404", path);
  }
  console.log("Public pages, sign-in gates, redirects and invalid routes passed");
}

async function checkBulletinImagePreview(page, lang) {
  const expected = existsSync("public/bulletin-preview.jpeg") ? "/bulletin-preview.jpeg" : `/guide/bulletin-${lang}.webp`;
  for (const edit of ["", "&edit=1"]) {
    await visit(page, "/design-preview?view=bulletin" + edit, ".bulletin-document");
    const image = page.locator('.bulletin-image[data-media="ready"] img');
    await image.waitFor();
    assert.ok(await image.evaluate(img => img.naturalWidth > 0));
    assert.equal(await image.getAttribute("src"), expected);
    assert.equal(await page.locator(".bulletin-document a").getAttribute("href"), expected);
  }
}

async function checkBulletinCalendarKeyboard(page) {
  await visit(page, "/design-preview?view=bulletin-calendar#calendar", 'button[data-date][aria-pressed="true"]');
  const selected = page.locator('button[data-date][aria-pressed="true"]');
  const grid = selected.locator("..");
  const first = grid.locator('button[data-date$="-01"][data-outside="false"]');
  await first.click();
  const start = await selected.getAttribute("data-date");
  const prior = new Date(new Date(start + "T00:00:00Z").getTime() - 86400000).toISOString().slice(0, 10);
  const address = page.url();
  await selected.press("ArrowLeft");
  await grid.locator(`button[data-date="${prior}"][aria-pressed="true"]:focus`).waitFor();
  assert.equal(await grid.locator('button[data-date][tabindex="0"]').count(), 1);
  await selected.press("ArrowRight");
  await grid.locator(`button[data-date="${start}"][aria-pressed="true"]:focus`).waitFor();
  await page.keyboard.press("Tab");
  assert.equal(await grid.locator("button[data-date]:focus").count(), 0);
  assert.equal(page.url(), address);
  console.log("Public bulletin calendar keyboard focus and month boundaries passed");
}

async function checkReader(page, mobile) {
  await visit(page, "/", guest);
  // Streamed markup may include a hidden copy. Still require exactly one visible shortcut.
  await page.locator('.mx-guest-shortcuts a[href="/bulletin#news"]:visible').click();
  await atBulletin(page, "#news", tabs + ':nth-child(2)[aria-pressed=true]');
  const views = page.getByRole("group", { name: mobile ? "광고 보기 방식" : "News view" }).getByRole("button");
  await views.first().waitFor();
  assert.deepEqual(await views.allTextContents(), mobile ? ["포스터", "목록"] : ["Posters", "List"]);
  assert.equal(await views.first().getAttribute("aria-pressed"), "true");
  await views.last().click();
  await page.reload();
  await views.last().and(page.locator('[aria-pressed="true"]')).waitFor();
  const newsTitle = page.locator(".web-bulletin-section article button strong:visible").first();
  await newsTitle.waitFor();
  assert.ok(await newsTitle.evaluate(title => {
    const rowTitle = document.querySelector(".web-bulletin-worship h4");
    const body = document.querySelector(".web-bulletin-worship .web-bulletin-row-content");
    const heading = getComputedStyle(title);
    const lead = getComputedStyle(title.nextElementSibling);
    return heading.fontSize === getComputedStyle(rowTitle).fontSize &&
      heading.fontWeight === getComputedStyle(rowTitle).fontWeight &&
      lead.fontSize === getComputedStyle(body).fontSize && lead.fontWeight === "400";
  }));
  await views.first().click();
  await page.goBack();
  await at(page, "/", guest);
  await page.locator('.mx-guest-shortcuts a[href="/bulletin#calendar"]:visible').click();
  await atBulletin(page, "#calendar", tabs + ':nth-child(4)[aria-pressed=true]');

  await visit(page, bulletin + "#notes", dialog + " .mx-login");
  assert.equal(await page.locator(".mx-group-prayers").count(), 0);
  await page.goBack();
  await at(page, bulletin + "#sharing", ".mx-note-trigger[aria-expanded=false]");
  await page.goForward();
  await at(page, bulletin + "#notes", dialog);
  await page.reload();
  await at(page, bulletin + "#notes", dialog + " .mx-login");
  await page.keyboard.press("Escape");
  await at(page, bulletin + "#sharing", ".mx-note-trigger[aria-expanded=false]");

  // Regression: closing notes used to leave #sharing in the address on all other tabs.
  for (const [index, fragment] of ["worship", "news", "sharing", "calendar", "info"].entries()) {
    await page.locator(tabs).nth(index).click();
    await at(page, bulletin + "#" + fragment, tabs + ":nth-child(" + (index + 1) + ")[aria-pressed=true]");
  }
  const pages = page.getByRole("navigation", { name: mobile ? "주보 페이지 이동" : "Bulletin pages" });
  await pages.getByRole("button").first().click();
  await at(page, bulletin + "#calendar", tabs + ":nth-child(4)[aria-pressed=true]");
  assert.equal(await pages.locator("span").textContent(), "04 / 05");
  await pages.getByRole("button").last().click();
  await at(page, bulletin + "#info", tabs + ":nth-child(5)[aria-pressed=true]");
  assert.equal(await pages.getByRole("button").count(), 1);
  await page.locator(tabs).first().click();
  await at(page, bulletin + "#worship", tabs + ":first-child[aria-pressed=true]");
  await page.reload();
  await at(page, bulletin + "#worship", tabs + ":first-child[aria-pressed=true]");
  // Section keyboard shortcuts preserve standard Tab navigation and honor the visible section order.
  const sectionButtons = page.locator(tabs);
  await sectionButtons.first().focus();
  for (const [key, index, fragment] of [["ArrowRight", 1, "news"], ["End", 4, "info"], ["ArrowRight", 4, "info"], ["ArrowLeft", 3, "calendar"], ["Home", 0, "worship"], ["ArrowLeft", 0, "worship"]]) {
    await page.keyboard.press(key);
    await at(page, bulletin + "#" + fragment, tabs + `:nth-child(${index + 1})[aria-pressed=true]:focus`);
  }
  await page.keyboard.press("Tab");
  await sectionButtons.nth(1).and(page.locator(":focus")).waitFor();
  assert.equal(await sectionButtons.first().getAttribute("aria-pressed"), "true");
  if (mobile) {
    const session = await page.context().newCDPSession(page);
    const heading = page.locator(".web-bulletin-worship h3").first();
    await heading.scrollIntoViewIfNeeded();
    const box = await heading.boundingBox();
    const y = Math.round(box.y + box.height / 2);
    for (const [type, x] of [["touchStart", 310], ["touchMove", 230], ["touchMove", 80], ["touchEnd", 0]]) {
      await session.send("Input.dispatchTouchEvent", { type, touchPoints: x ? [{ x, y }] : [] });
    }
    await session.detach();
    await at(page, bulletin + "#news", tabs + ":nth-child(2)[aria-pressed=true]");
  }

  await page.locator(tabs).nth(2).click();
  await page.locator(".mx-note-trigger").click();
  await at(page, bulletin + "#notes", dialog + " .mx-login");
  await page.locator(dialog + " .mx-note-archive-link").click();
  await at(page, "/space/notes?kind=sermon", "main .mx-login");
  await page.goBack();
  await at(page, bulletin + "#notes", dialog);
  await visit(page, "/prayer#notes", dialog + " .mx-login");
  await page.locator(dialog + " header button").click();
  await at(page, "/prayer#prayer-program", ".mx-reflection-trigger[aria-expanded=false]");
  // A direct link has no opener. Subsequent opens must return to the trigger.
  const reflection = page.locator(".mx-reflection-trigger");
  for (const action of ["Escape", "close", "back"]) {
    await reflection.focus();
    await page.keyboard.press("Enter");
    await at(page, "/prayer#notes", dialog);
    if (action === "back") await page.goBack();
    else if (action === "close") await page.locator(dialog + " header button").click();
    else await page.keyboard.press("Escape");
    await at(page, "/prayer#prayer-program", ".mx-reflection-trigger[aria-expanded=false]");
    await page.locator(".mx-reflection-trigger:focus").waitFor();
  }
}

async function checkDock(page) {
  await visit(page, "/", guest);
  // The development toolbar overlaps the mobile home link.
  await page.addStyleTag({ content: "nextjs-portal { display: none !important }" });
  for (const [path, selector] of [["/bulletin", tabs], ["/community", ".mx-login"], ["/space", ".mx-login"], ["/", guest]]) {
    await page.locator('.mx-bottom a[href="' + path + '"]').click();
    if (path === "/bulletin") await atBulletin(page, "", selector);
    else await at(page, path, selector);
    const current = page.locator('.mx-bottom [aria-current="page"]');
    assert.equal(await current.getAttribute("href"), path);
  }
}

async function checkSharedWorshipPreview(page, mobile) {
  const path = "/worship/preview?view=shared&first=1";
  await visit(page, path, "main progress");
  const dashboard = page.getByRole("heading", { name: mobile ? "예배 준비 대시보드" : "Worship prep dashboard", exact: true });
  await dashboard.waitFor();
  const main = page.locator("main");
  await main.getByText(mobile ? "열람 전용" : "View only", { exact: true }).waitFor();
  const progress = main.getByRole("progressbar");
  assert.equal(await progress.getAttribute("max"), "7");
  assert.equal(await progress.getAttribute("value"), "3");
  const cue = main.getByRole("link", { name: mobile ? "예배 큐시트" : "Service cue sheet", exact: true });
  const cuePath = await cue.getAttribute("href");
  assert.match(cuePath, /^\/worship\/preview\?.*view=shared.*cue=1.*date=/);
  if (mobile) {
    const box = await cue.boundingBox();
    assert.ok(box && box.height >= 44 && box.x >= 0 && box.x + box.width <= page.viewportSize().width,
      "Shared dashboard cue link must be a reachable touch target");
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Shared dashboard must not overflow horizontally");
  }
  await cue.click();
  await at(page, cuePath, "main #worship-cueClosing");
  const closing = main.getByRole("heading", { name: mobile ? "예배 후 광고 및 공동체 모임" : "Closing announcements & gathering", exact: true });
  await closing.waitFor();
  assert.equal(await main.getByRole("button", { name: /^(큐시트 편집|Edit cue sheet|담당자별 보기 편집|Edit assignment views)$/ }).count(), 0);
  assert.equal(await main.getByRole("link", { name: /^(지난 주일|Previous Sunday|다음 주일|Next Sunday)$/ }).count(), 0);
  if (mobile) assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), "Shared cue sheet must not overflow horizontally");
  await main.getByRole("button", { name: mobile ? "다음 순서" : "Next cue", exact: true }).click();
  await main.locator("li[data-selected-cue=true]").waitFor();
  assert.equal(await main.locator("li[data-selected-cue=true]").getAttribute("id"), "worship-cuePrepare");
  await main.getByRole("link", { name: mobile ? "전체 진행상황" : "All progress", exact: true }).click();
  await at(page, path, "main progress");
  console.log("Shared worship preview passed:", page.viewportSize().width, mobile ? "ko" : "en");
}

async function checkPersistentDock(page) {
  await visit(page, "/guide", "main h1");
  await page.addStyleTag({ content: "nextjs-portal { display: none !important }" });
  await page.evaluate(() => {
    const spacer = document.createElement("div");
    spacer.style.height = "1000px";
    spacer.setAttribute("aria-hidden", "true");
    document.body.append(spacer);
  });
  const dock = page.locator(".mx-bottom");
  for (const top of [0, 180, 360, 80]) {
    await page.evaluate(top => window.scrollTo({ top, behavior: "instant" }), top);
    await page.waitForFunction(top => Math.abs(scrollY - top) < 2, top);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    assert.ok(await dock.evaluate(el => {
      const r = el.getBoundingClientRect();
      return !el.hasAttribute("data-scroll-hidden") && r.top >= 0 && r.bottom <= innerHeight + 1 &&
        [...el.querySelectorAll("a")].every(a => {
          const rect = a.getBoundingClientRect();
          return rect.width >= 44 && rect.height >= 44 &&
            a.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2));
        });
    }), "The dock stays reachable in both scroll directions");
  }
}

async function checkPinnedSidebar(page) {
  const viewport = page.viewportSize();
  await visit(page, "/", guest);
  await page.locator("#header-menu-button").click();
  const panel = page.locator("#navigation-panel[open]");
  const pin = panel.locator(".nav-pin");
  await pin.click();
  await page.waitForFunction(() => document.querySelector("#navigation-panel[data-pinned=true]"));
  await panel.locator(".nav-list").waitFor();
  assert.equal(await pin.getAttribute("aria-pressed"), "true");
  assert.equal(await panel.getAttribute("data-pinned"), "true");
  // Chrome may expose the new dialog attributes one frame before the
  // ancestor :has() styles move the shell and release the fixed rail.
  await page.waitForFunction(() => {
    const rail = document.querySelector("#navigation-panel[open][data-pinned=true]");
    const shell = rail?.closest(".editorial-shell");
    return shell && shell.getBoundingClientRect().left > 0 && Math.abs(rail.getBoundingClientRect().left) <= 1;
  }, undefined, { timeout: 3000 });
  // Streaming can leave hidden copies of the page in the DOM. Measure the
  // rendered page (and its actual content), rather than the first DOM match.
  const geometry = () => {
    const rail = document.querySelector("#navigation-panel[open][data-pinned=true]");
    const content = [...document.querySelectorAll(".app-shell .page-transition")].find(el =>
      el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().height > 0);
    const main = content?.querySelector("main");
    const shell = rail?.closest(".app-shell");
    const measure = el => {
      if (!el) return null;
      const { left, right, top, width } = el.getBoundingClientRect();
      return { left, right, top, width };
    };
    return { rail: measure(rail), content: measure(content), main: measure(main), shell: measure(shell),
      viewport: document.documentElement.clientWidth, position: rail ? getComputedStyle(rail).position : null };
  };
  const measured = await page.evaluate(geometry);
  assert.ok(measured.rail && measured.content && measured.shell && measured.main &&
    measured.position === "fixed" && Math.abs(measured.rail.left) <= 1 && Math.abs(measured.rail.top) <= 1 &&
    measured.rail.width >= 280 && measured.shell.left >= measured.rail.right - 1 &&
    measured.content.left >= measured.rail.right - 1 && measured.main.left >= measured.rail.right - 1 &&
    measured.main.width > measured.viewport / 2,
  `Pin reserves space beside the page: ${JSON.stringify(measured)}`);
  await panel.locator('a[href="/guide"]').click();
  await at(page, "/guide", "main h1");
  assert.equal(await panel.getAttribute("data-pinned"), "true");
  await panel.locator('a[href="/guide"][aria-current="page"]').waitFor();
  await page.setViewportSize({ width: 1024, height: viewport.height });
  await page.waitForFunction(() => !document.querySelector("#navigation-panel[data-pinned=true]"));
  if (!await panel.isVisible()) await page.locator("#header-menu-button").click();
  const row = panel.locator(".nav-list a:visible").first();
  assert.ok((await row.boundingBox()).height >= 44, "Tablet menu rows are touch sized");
  await page.keyboard.press("Escape");
  await panel.waitFor({ state: "hidden" });
  await page.setViewportSize(viewport);
}

async function checkGroupListReturn(page) {
  const list = "/design-preview?view=groups#group-detail";
  const select = page.getByRole("combobox", { name: /^(순 선택|Select group)$/ });
  await visit(page, list, 'select[aria-label]:visible');
  await select.selectOption("group-2");
  const link = page.locator('a[href^="/members/"][href*="from=groups"]:visible').first();
  const href = await link.getAttribute("href");
  await link.click();
  await at(page, href, guest);
  await page.goBack();
  await at(page, list, 'select[aria-label]:visible');
  assert.equal(await select.inputValue(), "group-2", "Back restores the selected group");
  assert.equal(await page.locator('a[href^="/members/"][href*="from=groups"]:visible').first().getAttribute("href"), href);
}

async function checkMyCues(page) {
  const path = "/worship/preview?cue=1&ready=1&first=1&mine=host";
  await visit(page, path, "#worship-cueWelcome");
  const choice = page.getByRole("combobox", { name: /^(담당자별 보기|View by assignment)$/ });
  const assigned = page.locator('li[data-focus="primary"]');
  assert.equal(await choice.inputValue(), "mine");
  assert.equal(await assigned.count(), 3);
  assert.equal(await assigned.first().getAttribute("id"), "worship-cueWelcome");
  const bar = page.getByRole("navigation", { name: /^(내 순서|My cues)$/ });
  const prev = bar.getByRole("button", { name: /^(이전 담당 순서|Previous assigned cue)$/ });
  const next = bar.getByRole("button", { name: /^(다음 담당 순서|Next assigned cue)$/ });
  const current = bar.getByRole("button", { name: /순서로 이동$|^Go to / });
  const check = async index => {
    assert.match(await current.innerText(), new RegExp((index + 1) + " / 3"));
    assert.equal(await prev.isDisabled(), index === 0);
    assert.equal(await next.isDisabled(), index === 2);
    const row = assigned.nth(index);
    assert.ok((await current.innerText()).includes(await row.getByRole("heading").innerText()));
    const bounds = await bar.boundingBox();
    const heading = await row.getByRole("heading").boundingBox();
    assert.ok(heading.y >= bounds.y + bounds.height - 1 && heading.y + heading.height < page.viewportSize().height - 60);
  };
  await current.click();
  await check(0);
  await next.click();
  await check(1);
  await next.click();
  await check(2);
  await prev.click();
  await check(1);
  await prev.click();
  await check(0);
  await choice.selectOption("role:prayer");
  assert.equal(await bar.count(), 0);
  assert.equal(await assigned.getAttribute("id"), "worship-cuePrayer");
  await choice.selectOption("");
  assert.equal(await assigned.count(), 0);
  await choice.selectOption("mine");
  assert.equal(await assigned.count(), 3);
  assert.equal(page.url(), base + path);
  const navigator = page.getByRole("combobox", { name: /^(지금 확인할 순서|Cue to review)$/ });
  await navigator.selectOption("0");
  assert.equal(await page.locator("li[data-selected-cue=true]").getAttribute("id"), "worship-cuePrepare");
  await navigator.selectOption("");
  assert.equal(await page.locator("li[data-selected-cue=true]").count(), 0);
  await visit(page, path.replace("mine=host", "mine=prayer"), "#worship-cuePrayer");
  assert.equal(await choice.inputValue(), "mine");
  assert.equal(await bar.count(), 0);
  assert.equal(await page.locator('a[href="#worship-cuePrayer"]').count(), 1);
}

async function checkSavedRosterProposal(page, mobile) {
  const path = "/worship/preview?task=script&first=1&pending=1&view=editor";
  const generate = page.getByRole("button", { name: mobile ? "AI로 대본 만들기" : "Write script with AI", exact: true });
  await visit(page, path, "main");
  await generate.click();
  const proposal = page.getByRole("dialog", { name: mobile ? "새 대본 검토" : "Review new script" });
  await proposal.waitFor();
  await proposal.locator('[data-script-phase="end"]').click();
  const text = await proposal.innerText();
  assert.match(text, /최가명, 박예시/);
  assert.match(text, /오예시, 안가명/);
  assert.match(text, /목사님께서 이번 달 생일자, 새가족 분들을 위하여 기도해주시겠습니다/);
  assert.doesNotMatch(text, /확인 필요: 광고 명단/);
  const cancel = proposal.getByRole("button", { name: mobile ? "닫기" : "Close", exact: true });
  const use = proposal.getByRole("button", { name: mobile ? "새 대본 사용" : "Use new script", exact: true });
  const verify = async () => {
    const a = await cancel.boundingBox(), b = await use.boundingBox();
    assert.ok(a && b && a.width >= 44 && b.width >= 44 && a.height >= 48 && b.height >= 48,
      `Footer touch targets: ${JSON.stringify({a,b})}`);
    assert.ok(b.x - (a.x+a.width) >= 8, "Footer controls need independent spacing");
    assert.ok(Math.abs(a.y-b.y) <= 2 && b.y+b.height <= page.viewportSize().height &&
      a.x >= 0 && b.x+b.width <= page.viewportSize().width, `Footer viewport bounds: ${JSON.stringify({a,b})}`);
    if (mobile) assert.ok(a.width >= 88 && b.width > a.width, "Mobile footer controls must fill their grid tracks");
    return b;
  };
  const before = await verify();
  await proposal.evaluate(node => {
    const scroll = [...node.querySelectorAll("div")].find(el => el.scrollHeight > el.clientHeight + 20 && getComputedStyle(el).overflowY === "auto");
    if (!scroll) throw new Error("Expected independently scrolling script content");
    scroll.scrollTop = scroll.scrollHeight;
  });
  const after = await verify();
  assert.ok(Math.abs(before.y-after.y) <= 2, "Footer must remain visible when reading the final announcement");
  await cancel.click();
  await proposal.waitFor({state:"hidden"});
}

async function checkGreetingDraft(page) {
  const path="/worship/preview?task=script&view=editor&greeting=1";
  await visit(page,path,"main");
  await page.getByRole("button",{name:/^(대본 수정하기|대본 편집|Edit script)$/}).first().click();
  const raw=page.getByRole("textbox",{name:/대본 전체 직접 편집|Edit full script/});
  const original=await raw.inputValue();
  const generate=page.getByRole("button",{name:/인사말만 AI로|AI로 인사말만|Write greeting only with AI/});
  await generate.click();
  await raw.fill(original+"\n수동 시작 편집");
  await page.locator('button[data-script-phase="end"]').click();
  const end=await raw.inputValue();
  await raw.fill(end+"\n수동 종료 편집");
  const proposal=page.getByRole("dialog",{name:/회중 인사말만|Update congregation greeting only/});
  await proposal.waitFor();
  const lines=await proposal.locator("p[lang=ko]").allTextContents();
  assert.equal(lines.length,2);
  await proposal.getByRole("button",{name:/인사말 적용|Apply greeting/}).click();
  assert.equal(await raw.inputValue(),end+"\n수동 종료 편집");
  await page.locator('button[data-script-phase="start"]').click();
  assert.equal(await raw.inputValue(),(original+"\n수동 시작 편집").replace(lines[0],lines[1]));
  await generate.click();
  await raw.fill((await raw.inputValue()).replace(lines[1],"직접 수정한 인사말"));
  await proposal.waitFor();
  assert.ok(await proposal.getByRole("alert").count());
  assert.equal(await proposal.getByRole("button",{name:/인사말 적용|Apply greeting/}).isDisabled(),true);
  await proposal.getByRole("button",{name:/^(닫기|Close)$/}).click();
  assert.match(await raw.inputValue(),/직접 수정한 인사말/);
}

async function checkCueDraftPreview(page, mobile) {
  const path = "/worship/preview?cue=1&ready=1&first=1&assignee=1";
  await visit(page, path, "#worship-cueWelcome");
  const writes = [];
  const record = request => { if (request.method() === "POST") writes.push(request.url()); };
  page.on("request", record);
  try {
    const button = name => page.getByRole("button", { name, exact: true });
    await button(mobile ? "큐시트 편집" : "Edit cue sheet").click();
    const form = page.getByRole("form");
    await form.locator("summary").filter({ hasText: "새가족 간증" }).click();
    const lead = form.getByRole("combobox", { name: mobile ? "담당자" : "Lead", exact: true });
    await lead.selectOption("manual");
    const input = form.getByRole("textbox", { name: mobile ? "담당자 이름" : "Lead name", exact: true });
    await input.fill("Guest");
    const open = button(mobile ? "담당 순서 미리보기" : "Preview assigned cues");
    await open.scrollIntoViewIfNeeded();
    const position = await page.evaluate(() => scrollY);
    await open.click();
    const modal = page.getByRole("dialog", { name: mobile ? "저장 전 미리보기" : "Draft preview" });
    const focus = modal.getByRole("combobox");
    assert.equal(await focus.inputValue(), "person:Guest");
    const primary = modal.locator('li[data-focus="primary"]');
    assert.match(await primary.innerText(), /Guest/);
    await focus.selectOption("role:host");
    assert.equal(await primary.count(), 3);
    await button(mobile ? "다음 담당 순서" : "Next assigned cue").click();
    await focus.selectOption("role:prayer");
    assert.equal(await primary.getAttribute("id"), "draft-cuePrayer");
    assert.equal(await modal.locator('[data-focus="preparation"]').count(), 1);
    assert.equal(await modal.locator('a,button[type="submit"]').count(), 0);
    await page.keyboard.press("Escape");
    await modal.waitFor({ state: "hidden" });
    assert.equal(page.url(), base + path);
    assert.ok(Math.abs(await page.evaluate(() => scrollY) - position) < 3);
    assert.equal(await input.inputValue(), "Guest");
    assert.deepEqual(writes, []);
    page.once("dialog", dialog => dialog.accept());
    await button(mobile ? "편집 취소" : "Cancel editing").click();
    await form.waitFor({ state: "hidden" });
    assert.equal(await page.getByRole("combobox", { name: /^(담당자별 보기|View by assignment)$/ }).inputValue(), "");
    assert.equal(await page.getByText("Guest", { exact: true }).count(), 0);
  } finally {
    page.off("request", record);
  }
}

async function checkCompactFilters(browser) {
  const context = await browser.newContext({
    viewport: { width: 320, height: 568 }, reducedMotion: "reduce", serviceWorkers: "block",
  });
  try {
    await context.addCookies([
      { url: base, name: "newavely-locale", value: "en" },
      { url: base, name: "newavely-text-size", value: "large" },
    ]);
    await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
    const page = await context.newPage();
    const fits = async locator => assert.ok(await locator.evaluate(el =>
      document.documentElement.scrollWidth <= document.documentElement.clientWidth &&
      el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1));

    await visit(page, "/design-preview?view=new-family", ".new-family-stage-hint");
    assert.equal(await page.locator("main h1").innerText(), "Newcomers");
    await fits(page.locator(".new-family-stage-hint"));
    await page.getByRole("button", { name: "More filters" }).click();
    await page.locator(".new-family-filter-options select").first().selectOption("archived");
    await page.keyboard.press("Escape");
    const archived = page.locator('[data-stage="archived"][aria-pressed="true"]');
    await archived.waitFor();
    assert.ok(await archived.evaluate(el => el.getBoundingClientRect().right <= el.parentElement.getBoundingClientRect().right + 1));

    // P13: a course stage is not evidence that the member was actually registered.
    await visit(page, "/design-preview?view=new-family&state=completed-unlinked", ".new-family-registration-note");
    assert.equal(await page.locator(".new-family-registration-note").innerText(), "Member not linked");
    await page.locator("button.new-family-open-applicant").click();
    const unlinked = page.locator(".new-family-management-modal");
    await unlinked.waitFor();
    assert.ok(await unlinked.getByText("Completed · Member not linked", { exact: true }).isVisible());
    assert.ok(await unlinked.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
    await unlinked.locator(".editor-close-button").click();

    await visit(page, "/design-preview?view=new-family&state=registered-assigned", ".new-family-registration-note");
    assert.equal(await page.locator(".new-family-registration-note").innerText(), "Member linked");
    await page.locator("button.new-family-open-applicant").click();
    const linked = page.locator(".new-family-management-modal");
    await linked.waitFor();
    assert.ok(await linked.getByText(/^Assigned: /).isVisible());
    assert.equal(await linked.getByRole("button", { name: "Register member" }).count(), 0);
    await linked.locator(".editor-close-button").click();

    await visit(page, "/design-preview?view=members&state=inactive-status", "#member-filters");
    const memberFilters = page.locator("#member-filters");
    await memberFilters.locator(".member-extra-filters summary").click();
    const memberStatus = memberFilters.getByRole("combobox", { name: "Member status" });
    const includeInactive = memberFilters.locator(".roster-inactive-filter input");
    const inactiveRow = page.locator("#member-list tbody tr").filter({ hasText: "비활성 가상 멤버" });
    assert.equal(await inactiveRow.count(), 0);
    await memberStatus.selectOption("inactive");
    assert.equal(await includeInactive.isChecked(), true);
    await inactiveRow.waitFor();
    await includeInactive.uncheck();
    assert.equal(await memberStatus.inputValue(), "all");
    await inactiveRow.waitFor({ state: "detached" });
    assert.equal(await includeInactive.isChecked(), false);

    await visit(page, "/worship/preview/announcements?view=studio", "#approved-slides");
    const trigger = page.getByRole("button", { name: /^Select announcement/ });
    const picker = page.getByRole("dialog", { name: "Select announcement" });
    await trigger.click();
    await picker.waitFor();
    await page.keyboard.press("Escape");
    await picker.waitFor({ state: "hidden" });
    assert.ok(await trigger.evaluate(el => document.activeElement === el));
    await trigger.press("Enter");
    const choice = picker.getByRole("button", { name: /newcomer welcome gathering/ });
    await choice.waitFor();
    await fits(choice);
    await choice.click();
    await picker.waitFor({ state: "hidden" });
    assert.match(await trigger.innerText(), /newcomer welcome gathering/);
    await fits(trigger);
    assert.equal(await page.locator('#approved-slides [data-pwa-blocked="true"]').count(), 0);
  } finally {
    await context.close();
  }
}

async function checkWorkspaceTabs(page) {
  for (const [view, first, last] of [
    ["calendar", "calendar-month", "calendar-list"],
    ["attendance", "attendance-checklist", "attendance-stats"],
    ["groups", "group-overview", "group-detail"],
    ["members", "member-list", "duplicate-candidates"],
    ["new-family", "new-family-roster", "new-family-insights"],
  ]) {
    const path = "/design-preview?view=" + view + "#";
    // Streamed App Router markup can temporarily retain a hidden copy.
    // Check only the visible navigation, and still require the correct active tab.
    const firstTab = ".page-view-tabs:visible button:first-child:visible";
    const lastActive = ".page-view-tabs:visible button:last-child[aria-pressed=true]:visible";
    const firstActive = firstTab + "[aria-pressed=true]";
    await visit(page, path + last, lastActive);
    const panel = page.locator(".page-view:visible").first();
    const original = await panel.innerText();
    await page.locator(firstTab).click();
    await at(page, path + first, firstActive);
    assert.notEqual(await panel.innerText(), original, view);
    await page.goBack();
    await at(page, path + last, lastActive);
    await page.goForward();
    await at(page, path + first, firstActive);

    const buttons = page.locator(".page-view-tabs:visible button:visible");
    await buttons.first().focus();
    const hint = await buttons.first().evaluate(button => document.getElementById(button.getAttribute("aria-describedby"))?.textContent);
    assert.match(hint, /Home.*End/);
    await page.keyboard.press("Shift+ArrowRight");
    await at(page, path + first, firstActive + ":focus");
    await page.keyboard.press("Tab");
    await buttons.nth(1).and(page.locator(":focus")).waitFor();
    await at(page, path + first, firstActive);
    await page.keyboard.press("Shift+Tab");
    await at(page, path + first, firstActive + ":focus");

    for (const [key, fragment, target] of [
      ["ArrowLeft", first, firstActive], ["End", last, lastActive],
      ["ArrowRight", last, lastActive], ["Home", first, firstActive],
    ]) {
      await page.keyboard.press(key);
      await at(page, path + fragment, target + ":focus");
    }
    // The hidden member-create view sits between these two buttons.
    if (view === "members") {
      await page.keyboard.press("ArrowRight");
      await at(page, path + last, lastActive + ":focus");
      await page.keyboard.press("ArrowLeft");
      await at(page, path + first, firstActive + ":focus");
      await page.keyboard.press("Tab");
      await page.keyboard.press("End");
      await at(page, path + last, lastActive + ":focus");
      await page.keyboard.press("End");
      await page.goBack();
      await at(page, path + first, firstActive);
    }
    await page.reload();
    await at(page, path + first, firstActive);
  }
}

async function checkGraduationDraft(page) {
  const path = "/design-preview?view=new-family&state=graduation-draft";
  const tabs = page.locator(".page-view-tabs");
  const grad = tabs.getByRole("button",{name:/이번달 수료자|Monthly graduates/});
  const stats = tabs.getByRole("button",{name:/^통계$|^Statistics$/});
  const roster = tabs.getByRole("button",{name:/전체 새가족 명단|All newcomers/});
  await visit(page,path,".page-view-tabs");
  assert.equal(await page.locator("#monthly-graduates-title").count(),0,"No eager graduation read");
  await grad.click();
  const panel = page.locator("section[aria-labelledby=monthly-graduates-title]");
  const month = panel.locator("input[type=month]");
  const initialMonth = await month.inputValue();
  const add = panel.getByRole("button",{name:/^(추가|Add) 가상 새가족/});
  const save = panel.getByRole("button",{name:/명단 저장|Save list/});
  for (let i=0;i<3;i++) await add.first().click();
  assert.equal(await panel.getByText(/3 명 · 저장되지 않은 변경|3 people · Unsaved changes/).count(),1);
  await save.click();
  await panel.getByRole("alert").waitFor();
  await stats.click();
  await roster.click();
  await grad.click();
  assert.equal(await month.inputValue(),initialMonth);
  assert.equal(await panel.getByText(/3 명 · 저장되지 않은 변경|3 people · Unsaved changes/).count(),1);
  await page.goBack();
  await tabs.locator('button[aria-pressed="true"]').filter({hasText:/전체 새가족 명단|All newcomers/}).waitFor();
  await page.goForward();
  await panel.getByRole("alert").waitFor();
  assert.equal(await panel.getByText(/3 명 · 저장되지 않은 변경|3 people · Unsaved changes/).count(),1);
  await save.click();
  await panel.getByText(/수료자 명단을 저장했습니다|Graduation list saved/).waitFor();
  assert.equal(await panel.getAttribute("data-pwa-blocked"),"false");
  await visit(page,"/design-preview?view=new-family&state=graduation-roster#new-family-graduates","#monthly-graduates-title");
  const next = panel.getByRole("button",{name:/^(다음|Next)$/});
  await next.click();
  assert.match(await panel.getByText(/26–50 \/ 70/).textContent(),/26–50/);
  const picked = await add.first().getAttribute("aria-label");
  await add.first().click();
  await panel.locator("details summary").click();
  assert.ok(await panel.getByRole("button",{name:picked.replace(/^(추가|Add)/,lang=>lang==="Add"?"Remove":"제외")}).isVisible());
  const status = panel.getByRole("combobox",{name:/^(상태|Status)$/});
  const search = panel.getByRole("searchbox");
  await search.fill("P8-no-match-123");
  await status.selectOption("archived");
  assert.equal(await next.isDisabled(),true);
  assert.equal(await panel.getByText(/1 명 · 저장되지 않은 변경|1 people · Unsaved changes/).count(),1);
  const reset = panel.getByRole("button",{name:/검색·필터 초기화|Clear search and filters/});
  await reset.waitFor();
  const resetBox = await reset.boundingBox();
  assert.ok(resetBox && resetBox.height >= 44 && resetBox.width >= 44);
  await reset.click();
  assert.equal(await search.inputValue(),"");
  assert.equal(await status.inputValue(),"all");
  assert.equal(await search.evaluate(el => el === document.activeElement),true);
  assert.equal(await panel.getByText(/1 명 · 저장되지 않은 변경|1 people · Unsaved changes/).count(),1);
  assert.equal(await next.isDisabled(),false);
  page.once("dialog", dialog=>dialog.accept());
  await panel.getByRole("button",{name:/변경 취소$|^Discard changes$/}).click();
  assert.equal(await panel.getAttribute("data-pwa-blocked"),"false");
}

async function checkAttendanceDeleteVisibility(page) {
  const path = "/design-preview?view=attendance&eventId=worship-0";
  const menu = page.locator("#attendance-checklist summary").filter({ hasText: /회차 관리|Manage sessions/ });
  const remove = page.locator(".attendance-event-delete-inline");
  await visit(page, path, "#attendance-checklist");
  const groupFilter = page.locator("#attendance-checklist").getByRole("combobox", { name: /^(순|Group)$/ });
  assert.equal(await groupFilter.count(), 1, "Group filter must retain its accessible name");
  const list = page.locator("#attendance-checklist");
  const rows = list.locator(".snapshot-member-row");
  const unrecorded = list.getByRole("button", { name: /^(미기록|Not recorded)$/ });
  const absent = list.getByRole("button", { name: /^(결석|Absent)$/ });
  await unrecorded.click();
  assert.ok(await rows.count() > 0);
  assert.equal(await rows.filter({ has: page.locator("[data-unrecorded=true]") }).count(), await rows.count());
  assert.equal(await rows.filter({ hasText: "김예시" }).count(), 0);
  await absent.click();
  assert.equal(await rows.count(), 1);
  assert.equal(await rows.filter({ hasText: "김예시" }).count(), 1);
  assert.equal(await rows.locator("[data-attendance-status=absent]:not([data-unrecorded])").count(), 1);
  await list.getByRole("button", { name: /^(전체|All)$/ }).click();
  await menu.click();
  await remove.waitFor();
  // No authenticated session or valid event UUID: both scoped roles must fail closed.
  for (const role of ["staff", "assistant"]) {
    await visit(page, path + "&state=" + role, "#attendance-checklist");
    assert.equal(await remove.count(), 0);
    const response = page.waitForResponse(res => res.request().method() === "POST" && res.url().includes("view=attendance"));
    await menu.click();
    assert.equal(await remove.count(), 0);
    await (await response).finished();
    await page.getByRole("searchbox", { name: /지난 날짜 검색|Find a past date/ }).fill("2026-12");
    assert.equal(await remove.count(), 0);
  }
}

async function checkAttendanceByMember(page) {
  const path = "/design-preview?view=attendance&eventId=worship-0#attendance-members";
  await visit(page, path, "main");
  // The server renders the date checklist first. Its search box stays mounted after hydration.
  const roster = page.getByRole("region", { name: /^(멤버별|By member)$/ });
  const search = roster.getByRole("searchbox");
  await search.fill("P8-no-match-123");
  const reset = roster.getByRole("button",{name:/검색·필터 초기화|Clear search and filters/});
  await reset.waitFor();
  const box = await reset.boundingBox();
  assert.ok(box && box.height >= 44 && box.width >= 44);
  await reset.click();
  assert.equal(await search.inputValue(),"");
  assert.equal(await search.evaluate(el => el === document.activeElement),true);
  await search.fill("박예시");
  const member = roster.getByRole("button", { name: /박예시/, expanded: false });
  await member.click();
  const status = roster.getByRole("button", { name: /박예시 2026-12-06/ });
  assert.equal(await status.count(), 2);
  assert.equal(await status.first().getAttribute("aria-pressed"), "true");
  await roster.getByRole("button", { name: /^2026-12-06 ·/ }).click();
  const modal = page.getByRole("dialog");
  await modal.locator("footer button").click();
  assert.equal(await modal.locator("[name=memberId]").inputValue(), "fixture-1");
  assert.equal(await modal.locator("[name=excuseStartDate]").inputValue(), "2026-12-06");
  assert.deepEqual(await modal.locator("[name=eventId] option").evaluateAll(items => items.map(o => o.value).sort()), ["group-1", "worship-1"]);
  // This fixture has no signed-in session. A rejected save must not clear any field.
  const draft = {eventId:"group-1", reasonCategory:"work", excuseStartDate:"2026-12-01", excuseEndDate:"2026-12-12", note:"Keep my draft"};
  for (const [name,value] of Object.entries(draft)) {
    const input = modal.locator("[name=" + name + "]");
    if (name === "eventId" || name === "reasonCategory") await input.selectOption(value);
    else await input.fill(value);
  }
  await modal.locator("button[type=submit]").click();
  await modal.getByRole("alert").waitFor();
  for (const [name,value] of Object.entries(draft)) {
    assert.equal(await modal.locator("[name=" + name + "]").inputValue(), value, name);
  }
  await page.keyboard.press("Escape");
  await modal.waitFor({ state: "hidden" });
}

async function checkPrayerArchiveSearch(page) {
  await visit(page, "/design-preview?view=prayer-archive", ".prayer-archive-open");
  await page.locator(".prayer-archive-open").click();
  const dialog = page.locator("dialog.prayer-archive");
  const search = dialog.getByRole("searchbox");
  await dialog.getByRole("button", { name: /Fixture A/ }).waitFor();
  await search.fill("absent fixture");
  const partial = dialog.getByRole("status").filter({ hasText: /불러온 기록|loaded history/ });
  await partial.waitFor();
  await dialog.getByRole("button", { name: /이전 찬양 더 보기|Load older songs/ }).click();
  await dialog.getByRole("status").filter({ hasText: /보관함에 검색 조건|No archived songs match/ }).waitFor();
  const reset = dialog.getByRole("button", { name: /검색어 지우기|Clear search/ });
  const box = await reset.boundingBox();
  assert.ok(box && box.height >= 44 && box.width >= 44);
  await reset.click();
  assert.equal(await search.inputValue(), "");
  assert.equal(await search.evaluate(el => el === document.activeElement), true);
  await dialog.getByRole("button", { name: /Fixture B/ }).click();
  await page.locator("output").filter({ hasText: "Fixture B" }).waitFor();
}

async function checkPlannerRates(page) {
  const board = 'main [data-view="groups"]';
  await visit(page, "/design-preview?view=year-practice", board);
  const people = page.locator(board).getByRole("button").filter({ hasText: /%/ });
  await page.locator("summary").filter({ hasText: /출석률 조회 · 정렬|Attendance rates · sorting/ }).click();
  await page.getByRole("button", { name: /^(출석률 조회|Show rates)$/ }).click();
  await people.first().waitFor();
  const original = await people.allInnerTexts();
  assert.ok(original.length > 1);
  assert.ok(original.every(row => /\d+\/\d+/.test(row)));
  const sort = page.getByRole("combobox", { name: /^(목록 정렬|List order)$/ });
  for (const order of ["low", "high", "default"]) {
    await sort.selectOption(order);
    assert.deepEqual((await people.allInnerTexts()).sort(), [...original].sort());
  }
  assert.deepEqual(await people.allInnerTexts(), original);
  assert.equal(await page.getByRole("button", { name: /^(개인별 출석률|Individual attendance)$/ }).count(), 0);
}

// Measure while the pointer is still down. The global button press effect
// used to move the text handle away from its anchor until pointerup.
async function checkSlideDrag(page) {
  await visit(page, "/worship/preview/announcements?view=studio", "#approved-slides");
  const studio = page.locator("#approved-slides");
  const button = name => studio.getByRole("button", { name });
  await button(/^(서체·배치|Type)$/).click();
  await button(/^(자유 배치 시작|Start free layout)$/).click();
  const handle = button(/^(제목 이동|Move title)$/);
  await handle.evaluate(el => el.scrollIntoView({ block: "center", behavior: "instant" }));
  const center = () => handle.evaluate(el => {
    const r = el.getBoundingClientRect();
    return [r.x + r.width / 2, r.y + r.height / 2];
  });
  const [x, y] = await center();
  const check = async (dx, dy) => {
    const [left, top] = await center();
    assert.ok(Math.abs(left-x-dx) < 0.6 && Math.abs(top-y-dy) < 0.6,
      `Expected slide movement (${dx}, ${dy}), got (${left-x}, ${top-y})`);
  };
  await page.mouse.move(Math.round(x)-23, Math.round(y)+3);
  await page.mouse.down();
  try {
    await handle.evaluate(el => Promise.all(el.getAnimations().map(animation => animation.finished)));
    await check(0, 0);
    await page.mouse.move(Math.round(x)-6, Math.round(y)+12);
    await page.waitForFunction(el => parseFloat(el.style.left) > 50, await handle.elementHandle());
    await check(17, 9);
  } finally {
    await page.mouse.up();
  }
  await check(17, 9);
  assert.equal(await studio.locator('[data-pwa-blocked="true"]').count(),1);
  await studio.getByText(/저장하지 않은 작업이 있습니다|Unsaved work/).waitFor();
  const scenarios=page.locator('aside details:has(nav[aria-label="Preview scenarios"])');
  await scenarios.locator("summary").click();
  const exit=page.locator('nav[aria-label="Preview scenarios"] a[href="/worship/preview/announcements"]');
  let warned=false;
  page.once("dialog",async dialog=>{warned=true;await dialog.dismiss();});
  await exit.click();
  assert.ok(warned,"Dirty studio must warn before leaving");
  assert.equal(await studio.locator('[data-pwa-blocked="true"]').count(),1);
  page.once("dialog",dialog=>dialog.accept());
  await exit.click();
  await page.waitForURL(base+"/worship/preview/announcements");
}

async function checkSampleSlideArchive(page) {
  await visit(page, "/worship/preview/announcements?view=sample-studio", "#approved-slides");
  const studio = page.locator("#approved-slides");
  const launch = studio.getByRole("button", { name: /^(슬라이드 보관함|Slide archive)$/ });
  const archive = studio.getByRole("dialog", { name: /^(슬라이드 보관함|Slide archive)$/ });
  const title = studio.getByRole("textbox", { name: /화면 제목|Slide title/ });
  const before = await title.inputValue();
  await launch.click();
  await archive.getByText(/겨울 환영 포스터|Winter welcome poster/).waitFor();
  await archive.getByRole("combobox", { name: /보관함 선택|Archive source/ }).selectOption("sample-team");
  await archive.getByText(/지난주 팀 시안|Last week's team design/).click();
  await archive.getByRole("button", { name: /디자인 적용|Apply design/ }).click();
  await archive.waitFor({ state: "hidden" });
  assert.equal(await title.inputValue(), before);
  assert.equal(await studio.getByRole("button", { name: /AI 제안 받기|Get AI suggestion/ }).count(), 0);
  await studio.getByRole("button", { name: /^(한 단계 취소|Undo)$/ }).click();
}

async function checkBirthdayDraft(page) {
  const path = "/worship/preview/announcements?role=editor&date=";
  const form = page.locator("#ads-item-form");
  const add = page.getByRole("button", { name: /생일 축하 추가|Add .* birthdays/ });
  const after = page.locator('[aria-labelledby="ads-phase-end"] summary strong');
  await visit(page, path + "2026-12-27", "#ads-list-title");
  await add.click();
  await form.getByRole("status").waitFor();
  assert.equal(await form.locator("textarea").inputValue(), "생일자: 이새빛, 한소망, 강기쁨");
  const schedule = form.getByText(/매월 첫째 주 예배 후|after worship on the first Sunday/);
  await schedule.waitFor();
  const title = form.locator("input").first();
  for (const name of ["새가족 등록", "새가족 수료", "순모임"]) {
    await title.fill(name);
    assert.equal(await schedule.isVisible(), name !== "순모임");
  }
  await title.fill("12월 생일 축하");
  let discardPrompt = false;
  page.once("dialog", async prompt => {
    discardPrompt = prompt.type() === "confirm";
    await prompt.accept();
  });
  await page.getByRole("button", { name: /^(취소|Cancel)$/ }).click();
  assert.ok(discardPrompt, "Discarding an imported birthday list should require confirmation");
  await form.waitFor({ state: "hidden" });
  assert.deepEqual(await after.allTextContents(), ["순모임"]);

  await visit(page, path + "2027-01-03", "#ads-list-title");
  await add.click();
  await form.getByRole("status").waitFor();
  assert.equal(await form.locator("input").first().inputValue(), "1월 생일 축하");
  assert.equal(await form.locator("select").first().inputValue(), "end");
  assert.equal(await form.locator("textarea").inputValue(), "생일자: 박하늘, 김봄");
  await form.locator("textarea").fill("축하합니다!\n생일자: 예전명단");
  await page.locator('button[form="ads-item-form"]').click();
  await form.waitFor({ state: "hidden" });
  await page.getByRole("button", { name: /생일자 갱신|Refresh .* birthdays/ }).click();
  await form.getByRole("status").waitFor();
  assert.equal(await form.locator("textarea").inputValue(), "축하합니다!\n생일자: 박하늘, 김봄");
  await page.locator('button[form="ads-item-form"]').click();
  await form.waitFor({ state: "hidden" });
  assert.deepEqual(await after.allTextContents(), ["1월 생일 축하"]);
}

// Hit-test both edges. A visible bounding box can still sit under the header or dock.
async function checkAnnouncementOrder(page) {
  const start = '[aria-labelledby="ads-phase-start"]';
  await visit(page, "/worship/preview/announcements?role=owner", start);
  const trigger = page.locator(start + ' button[aria-haspopup="dialog"]');
  const titles = page.locator(start + " summary strong");
  const after = page.locator('[aria-labelledby="ads-phase-end"] summary strong');
  const before = await titles.allTextContents();
  const other = await after.allTextContents();
  const panel = page.locator("dialog[open][data-ordering]");
  const handles = panel.locator("li > button:first-child");
  const save = panel.getByRole("button", { name: /^(순서 저장|Save order)$/ });

  await trigger.click();
  await handles.first().waitFor();
  assert.ok(await save.isDisabled());
  await panel.locator("li > button:last-child").first().click();
  assert.ok(await save.isEnabled());
  let discardPrompt = false;
  page.once("dialog", async prompt => {
    discardPrompt = prompt.type() === "confirm";
    await prompt.accept();
  });
  await panel.getByRole("button", { name: /^(취소|Cancel)$/ }).click();
  await panel.waitFor({ state: "hidden" });
  assert.ok(discardPrompt, "Discarding changed announcement order must be explicit");
  assert.deepEqual(await titles.allTextContents(), before);

  await trigger.click();
  await handles.first().focus();
  await page.keyboard.press("Space");
  // Wait for the drag sensor to measure the list and announce each target.
  const live = panel.locator("[aria-live]");
  await live.filter({ hasText: before[0] }).waitFor({ state: "attached" });
  // dnd-kit installs its keyboard listener in a separate task after announcing pickup.
  await panel.locator("li[data-dragging]").waitFor();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.keyboard.press("ArrowDown");
  await live.filter({ hasText: before[1] }).waitFor({ state: "attached" });
  await page.keyboard.press("Space");
  await save.click();
  await panel.waitFor({ state: "hidden" });
  assert.deepEqual(await titles.allTextContents(), [before[1], before[0], ...before.slice(2)]);
  assert.deepEqual(await after.allTextContents(), other);
}

// Exercise the same open panel throughout each rotation. Geometry alone misses a sticky header
// intercepting a tap, so probe the control at both edges as well as its center.
async function checkMemberCards(page) {
  const requests = [];
  const endpoint = base + "/api/member-card";
  const handler = route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: { name: "김하은", avatar: { kind: "preset", preset: "bible-noah" },
      ministries: ["찬양팀", "새가족팀"], group: "믿음 1순", message: "오늘도 감사해요" } });
  };
  const original = page.viewportSize();
  await page.route(endpoint, handler);
  try {
    const names = ".member-list-table strong [data-profile-name]";
    await page.mouse.move(1, 1);
    await visit(page, "/design-preview?view=members", names);
    const name = page.locator(names).first();
    const card = page.locator("[data-profile-panel]");
    const mobile = original.width <= 760;
    assert.equal(requests.length, 0);
    if (mobile) await name.click();
    else await name.hover();
    await card.getByText("오늘도 감사해요").waitFor();
    assert.equal(await card.evaluate(el => el.matches("dialog:modal")), mobile);
    assert.equal(await card.locator("header strong").textContent(), "김하은");
    assert.deepEqual(await card.locator("dd").allTextContents(), ["찬양팀 · 새가족팀", "믿음 1순"]);
    assert.equal(new URL(await card.locator("img").getAttribute("src"), base).pathname, "/avatars/bible/01-noah.webp");
    if (!mobile) await name.click();
    await page.mouse.move(1, 1);
    for (const [width, height] of [[320,568],[430,932],[844,390]]) {
      await page.setViewportSize({ width, height });
      await page.waitForFunction(() => {
        const panel = document.querySelector("[data-profile-panel]");
        if (!panel) return false;
        const r = panel.getBoundingClientRect();
        return r.x >= 0 && r.y >= 0 && r.right <= innerWidth && r.bottom <= innerHeight
          && (innerWidth <= 760 ? panel.matches("dialog:modal") && r.bottom === innerHeight
            && r.width === innerWidth && panel.scrollWidth === panel.clientWidth : !panel.matches("dialog"));
      });
    }
    assert.deepEqual(requests, [{ id: await name.getAttribute("data-profile-id") }]);
    await page.keyboard.press("Escape");
    await card.waitFor({ state: "hidden" });
    assert.equal(await page.locator("#member-detail").isVisible(), false);
    await page.setViewportSize(original);
    await page.locator(".member-list-table .member-avatar-trigger").first().click();
    await card.getByText("오늘도 감사해요").waitFor();
    await card.locator("header button").click();
    await card.waitFor({ state: "hidden" });
    await page.keyboard.press("Tab");
    assert.equal(await name.evaluate(el => el === document.activeElement), true);
    if (mobile) {
      assert.equal(await card.count(), 0, "Tab alone must not open a modal");
      await page.keyboard.press("Enter");
    }
    await card.getByText("오늘도 감사해요").waitFor();
    if (mobile) {
      assert.equal(await card.evaluate(el => el.contains(document.activeElement)), true);
      await page.mouse.click(10, 30);
      await card.waitFor({ state: "hidden" });
      assert.equal(await name.evaluate(el => el === document.activeElement), true);
      assert.equal(await page.locator("#member-detail").isVisible(), false);
    } else await page.keyboard.press("Escape");
    await card.waitFor({ state: "hidden" });
    await page.locator(".member-list-table .table-action").first().click();
    await page.locator("#member-detail").waitFor();
  } finally {
    await page.setViewportSize(original);
    await page.unroute(endpoint, handler);
  }
}

async function checkAttendanceCard(page) {
  const original = page.viewportSize();
  const endpoint = base + "/api/member-card";
  const requests = [];
  const handler = route => {
    requests.push(route.request().postDataJSON());
    return route.fulfill({ json: {
      name: "박예시 (Jonathan Christopher Lee)", group: "시애틀 다운타운 소망 1순",
      ministries: ["예배준비팀", "찬양팀", "새가족팀", "안내팀", "미디어팀", "중보기도팀"],
      message: "작은 일에도 감사하고 한 주 동안 서로를 위해 기도하기를 소망합니다. Have a wonderful and blessed week!",
    } });
  };
  await page.route(endpoint, handler);
  try {
    const member = '[data-profile-id="fixture-1"]';
    await visit(page, "/design-preview?view=attendance&eventId=worship-0", member);
    const name = page.locator("#attendance-checklist " + member).first();
    const card = page.locator("[data-profile-panel]");
    const close = card.locator("header button");
    const action = card.locator(".profile-card-action");
    const overview = page.locator("dialog[open]").filter({ has: page.locator("h2 " + member) });
    await name.click();
    await page.mouse.move(1, 1);
    await card.locator("dl").waitFor();

    // Keyboard activation makes the browser's automatic dialog focus visible even in Chrome.
    await action.press("Enter");
    await overview.waitFor();
    await card.waitFor({ state: "detached" });
    await page.keyboard.press("Escape");
    await overview.waitFor({ state: "detached" });
    await card.waitFor({ state: "detached" });
    assert.deepEqual(requests, [{ id: "fixture-1" }]);

    await name.click();
    await page.mouse.move(1, 1);
    await card.locator("dl").waitFor();
    await page.setViewportSize({ width: 568, height: 320 });
    await action.scrollIntoViewIfNeeded();
    for (const control of [action, close]) {
      // A normal Playwright click would first scroll an offscreen control back into view.
      assert.ok(await control.evaluate(el => {
        const r = el.getBoundingClientRect();
        return r.height >= 44 && [r.top + 2, r.bottom - 2].every(y =>
          el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
      }), "The profile action and close button must both be reachable after scrolling");
    }
    await close.click();
    await card.waitFor({ state: "detached" });
    assert.equal(await overview.count(), 0);
  } finally {
    await page.setViewportSize(original);
    await page.unroute(endpoint, handler);
  }
}

async function checkRotation(page) {
  const original = page.viewportSize();
  const cdp = await page.context().newCDPSession(page);
  const portrait = [390, 844, { top: 47, bottom: 34 }];
  const landscape = [844, 390, { left: 47, right: 47, bottom: 21 }];
  async function rotate([width, height, insets = {}]) {
    await page.setViewportSize({ width, height });
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets });
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  }
  async function reachable(control, [width, height, safe = {}]) {
    const ok = await control.evaluate((el, inset) => {
      const r = el.getBoundingClientRect();
      return r.left >= (inset.left || 0) - 1 && r.right <= innerWidth - (inset.right || 0) + 1 &&
        r.top >= (inset.top || 0) - 1 && r.bottom <= innerHeight - (inset.bottom || 0) + 1 &&
        r.height >= 40 && [r.top + 3, r.top + r.height / 2, r.bottom - 3].every(y =>
          el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
    }, safe);
    assert.ok(ok, `${control} covered at ${width}×${height}`);
  }

  try {
    await rotate(portrait);
    await checkColdPhoto(page, rotate, reachable);
    await rotate(portrait);
    for (const [view, trigger, panel] of [
      ["members", ".member-list-table .table-action", "#member-detail"],
      ["new-family", "button.new-family-open-applicant", ".new-family-management-modal"],
      ["prayer-reader", ".prayer-source-link[aria-haspopup=dialog]", ".prayer-score-dialog[open]"],
    ]) {
      await visit(page, "/design-preview?view=" + view, trigger);
      await page.locator(trigger).first().click();
      const content = page.locator(panel);
      const close = content.locator(view === "prayer-reader" ? "header button" : ".editor-close-button").first();
      await close.waitFor();
      for (const size of [portrait, landscape, [568, 320], [320, 568], landscape, portrait]) {
        await rotate(size);
        await reachable(close, size);
        assert.ok(await content.evaluate(el => el.scrollWidth <= el.clientWidth + 1), view);
      }
      if (view !== "prayer-reader") {
        await content.locator(".editable-form-tools .action-icon").first().click();
        await content.locator(".action-options-panel button").first().click();
        const field = content.locator(".editable-form textarea").first();
        const save = content.locator(".editable-form button[type=submit]").first();
        await page.waitForFunction(() => document.activeElement?.closest(".editable-form-fields"));
        await field.fill("Rotation draft");
        for (const size of [landscape, portrait]) {
          await rotate(size);
          await save.evaluate(el => el.scrollIntoView({ block: "center" }));
          await reachable(save, size);
          assert.equal(await field.inputValue(), "Rotation draft");
        }
        if (view === "new-family") {
          const status = content.locator('select[name="status"]');
          const group = content.locator('select[name="expectedGroup"]');
          await status.selectOption("contacted");
          const [picked] = await group.selectOption({ index: 1 });
          let writes = 0;
          const track = request => { if (request.method() === "POST") writes++; };
          page.on("request", track);
          try {
            await page.context().setOffline(true);
            await save.click();
            await content.getByRole("alert").filter({ hasText: /연결이 끊겼습니다|offline/i }).waitFor();
          } finally {
            await page.context().setOffline(false);
            page.off("request", track);
          }
          assert.equal(writes, 0, "Offline saves must not send a request");
          const prompts = [];
          page.once("dialog", prompt => { prompts.push(prompt.type()); return prompt.dismiss(); });
          await close.click();
          assert.deepEqual(prompts, ["confirm"]);
          assert.ok(await content.isVisible());
          assert.equal(await field.inputValue(), "Rotation draft");
          assert.equal(await status.inputValue(), "contacted");
          assert.equal(await group.inputValue(), picked);
          page.once("dialog", prompt => prompt.accept());
          await close.click();
          await content.waitFor({ state: "hidden" });
          await page.locator(trigger).first().click();
          await content.waitFor();
          assert.notEqual(await field.inputValue(), "Rotation draft");
          assert.equal(await content.getByRole("alert").count(), 0, "Discarded drafts must not leave stale errors");
        }
      }
      await close.click();
      await content.waitFor({ state: "hidden" });
    }

    await visit(page, "/", "#header-menu-button");
    await page.locator("#header-menu-button").click();
    const menu = page.locator("#navigation-panel[open]");
    const preferences = menu.locator(".nav-preferences-toggle");
    const dismiss = menu.locator(".nav-overlay-header .header-menu-tools button");
    await preferences.waitFor();
    for (const size of [portrait, landscape, [782, 363], [568, 320], portrait]) {
      await rotate(size);
      await reachable(dismiss, size);
      // The preferences row spans the viewport. Its label and icon are padded inside the safe area.
      await reachable(preferences, size.slice(0, 2));
      await preferences.click();
      await menu.locator(".nav-preferences-controls").waitFor();
      await reachable(dismiss, size);
      await preferences.click();
    }
    await dismiss.click();
    await menu.waitFor({ state: "hidden" });

    await rotate(portrait);
    await visit(page, "/design-preview?view=prayer-reader&edit=1&state=edit", ".prayer-save-bar");
    const save = page.locator(".prayer-save-bar button[type=submit]");
    const cancel = page.locator(".prayer-save-bar button[type=button]");
    const field = page.locator(".prayer-edit-row textarea:visible").first();
    // A click or scrollIntoView on Save would hide a regression to normal document flow.
    for (const size of [portrait, landscape, [568, 320], [600, 290], landscape, portrait]) {
      await rotate(size);
      for (const fraction of [0, 0.5, 1]) {
        await page.evaluate(f => window.scrollTo({ top: (document.documentElement.scrollHeight - innerHeight) * f, behavior: "instant" }), fraction);
        await reachable(save, size);
        await reachable(cancel, size);
        if (fraction < 1) {
          const gap = await save.evaluate(el => innerHeight - el.getBoundingClientRect().bottom);
          assert.ok(gap <= Math.max(12, size[2]?.bottom || 0) + 1, "Save moved away from the bottom");
        }
      }
      await reachable(page.locator(".prayer-add-row"), size);
    }
    await rotate(landscape);
    for (const overlay of [false, true]) {
      await checkKeyboardWindow(page, field, save, landscape[0], 180, overlay);
      await page.evaluate(() => window.scrollTo({ top: 0, behavior: "instant" }));
      await reachable(save, landscape);
    }

    const reason = 'button[data-attendance-status="excused"]';
    await visit(page, "/design-preview?view=attendance&eventId=worship-0", reason);
    for (const width of [390, 460, 461, 568, 667, 760, 761, 844, 390]) {
      await rotate([width, width < 461 ? 844 : 320]);
      const clipped = await page.locator("button[data-attendance-status]:visible").evaluateAll(buttons =>
        buttons.filter(b => b.scrollWidth > b.clientWidth + 1 || b.scrollHeight > b.clientHeight + 1)
          .map(b => b.dataset.attendanceStatus));
      assert.deepEqual(clipped, [], "Attendance labels at " + width);
      assert.ok(await page.locator(reason).first().isVisible());
    }
  } finally {
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
    await cdp.detach();
    await page.setViewportSize(original);
  }
}

async function checkKeyboardWindow(page, field, action, width, height, overlay = false) {
  const previous = page.viewportSize();
  const settle = () => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await field.focus();
  await settle();
  if (overlay) {
    // Like an iOS keyboard, leave the layout viewport at its original size.
    await page.evaluate(h => {
      Object.defineProperty(visualViewport, "height", { configurable: true, value: h });
      visualViewport.dispatchEvent(new Event("resize"));
    }, height);
  } else {
    await page.setViewportSize({ width, height });
  }
  await page.waitForFunction(h => document.documentElement.style.getPropertyValue("--visible-height") === h + "px", height);
  const uncovered = el => {
    const r = el.getBoundingClientRect();
    return r.height >= 40 && [r.top + 2, r.bottom - 2].every(y =>
      y < visualViewport.height && el.contains(document.elementFromPoint(r.left + r.width / 2, y)));
  };
  await settle();
  assert.ok(await field.evaluate(uncovered), "Field clipped at " + width + "×" + height);
  assert.equal(await page.locator(".mx-bottom:visible").count(), 0);
  await action.evaluate(button => button.scrollIntoView({ block: "center" }));
  await settle();
  assert.ok(await action.evaluate(uncovered), "Action clipped at " + width + "×" + height);
  assert.ok(await field.evaluate(el => el === document.activeElement));
  // Dismiss without blur, as with Android Back or the iOS keyboard control.
  if (overlay) {
    await page.evaluate(() => {
      delete visualViewport.height;
      visualViewport.dispatchEvent(new Event("resize"));
    });
  } else {
    await page.setViewportSize(previous);
  }
  await page.waitForSelector("html[data-keyboard]", { state: "detached" });
  await settle();
  assert.ok(await field.evaluate(el => el === document.activeElement));
  assert.ok(await action.evaluate(uncovered), "Action covered after keyboard dismissal");
  await field.blur();
}

async function checkKeyboardReturn(page) {
  const previous = page.viewportSize();
  const search = page.locator("main input[type=search]:visible").first();
  await visit(page, "/design-preview?view=members", "main input[type=search]");
  const options = page.locator("main .action-options").first();
  const panel = options.locator(".action-options-panel");
  const trigger = options.locator(":scope > button");
  for (const legacy of [false, true]) {
    if (legacy) {
      // Reproduce Chrome 91 without native popover support.
      await trigger.evaluate(el => el.removeAttribute("popovertarget"));
      await panel.evaluate(el => Object.defineProperty(el, "showPopover", { value: undefined }));
    }
    assert.equal(await panel.isVisible(), false);
    await trigger.click();
    await panel.waitFor();
    if (legacy) await page.mouse.click(10, 200);
    else await page.keyboard.press("Escape");
    await panel.waitFor({ state: "hidden" });
    const heading = await page.locator("main h1").first().boundingBox();
    assert.ok(heading.width > 50 && heading.height <= 60, "Member title wrapped beside settings");
  }
  await search.focus();
  for (const height of [502, 340]) {
    await page.setViewportSize({ ...previous, height });
    await page.waitForSelector("html[data-keyboard]");
    assert.equal(await page.locator(".mx-bottom:visible").count(), 0);
    await page.setViewportSize(previous);
    await page.waitForFunction(() => {
      const dock = document.querySelector(".mx-bottom").getBoundingClientRect();
      return !document.documentElement.hasAttribute("data-keyboard") &&
        getComputedStyle(document.querySelector(".sidebar")).position === "sticky" &&
        dock.height > 0 && Math.abs(dock.bottom - innerHeight) < 1;
    });
    assert.ok(await search.evaluate(el => el === document.activeElement));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  }
}

async function checkGroupPrayerRefresh(page) {
  const endpoint = base + "/api/member-space";
  let groupName = "Group A";
  let member = "First";
  const handler = route => {
    const { op } = route.request().postDataJSON();
    if (op === "sessions") return route.fulfill({ json: { groupName, items: [], groupMembers: [{ name: member }] } });
    if (op === "group_prayers") return route.fulfill({ json: { groupName, scope: groupName, items: [] } });
    return route.abort();
  };
  await page.route(endpoint, handler);
  try {
    await visit(page, "/design-preview?view=member-space&edit=community&state=group", ".mx-group-members");
    const invite = page.getByRole("button", { name: /우리 순을 위한 기도|Pray for our group/ });
    const board = page.locator("main .mx-group-prayers");
    const refresh = page.locator("main > button").filter({ hasText: /^(새로고침|Refresh)$/ });
    await board.locator("summary").click();
    for (const [group, name] of [["Group A", "Second"], ["Group A", "Third"], ["Group B", "Fourth"]]) {
      groupName = group;
      member = name;
      await refresh.click();
      await page.locator(".mx-group-members").getByText(member, { exact: true }).waitFor();
      assert.equal(await invite.count(), 1);
      assert.equal(await board.count(), 1);
      assert.equal(await board.evaluate(el => el.open), groupName === "Group A");
    }
  } finally {
    await page.unroute(endpoint, handler);
  }
}

async function checkVisitHistory(page) {
  const endpoint = base + "/api/member-space";
  const warnings = [];
  const onConsole = message => {
    if (/key.*prop is being spread into JSX/i.test(message.text())) warnings.push(message.text());
  };
  let reads = 0;
  const handler = route => {
    if (route.request().postDataJSON().op !== "history") return route.abort();
    if (++reads === 1) return route.fulfill({ json: { error: "unavailable" } });
    return route.fulfill({ json: [{ date: "2026-12-27", title: "주일 예배", status: "present" }] });
  };
  page.on("console", onConsole);
  await page.route(endpoint, handler);
  try {
    const retry = 'main [role="alert"] button';
    await visit(page, "/design-preview?view=member-space&edit=attendance", retry);
    await page.locator(retry).click();
    await page.locator('main tbody time[datetime="2026-12-27"]').waitFor();
    assert.equal(await page.locator("main tbody tr").count(), 1);
    assert.deepEqual(warnings, []);
  } finally {
    page.off("console", onConsole);
    await page.unroute(endpoint, handler);
  }
}

async function checkMemberNotes(page, mobile) {
  const calls = [];
  await page.route(base + "/api/member-space", async route => {
    const { op } = route.request().postDataJSON();
    calls.push(op);
    const json = op === "current"
      ? { date: "2026-12-13", edition: "fixture", current: true, body: "", applications: [], revision: null }
      : { groupName: "Fixture", scope: "fixture", items: [] };
    await route.fulfill({ json });
  });
  const path = "/design-preview?view=member-bulletin";
  await visit(page, path + "#sharing", ".mx-note-trigger");
  const trigger = page.locator('button[aria-controls="sermon-notes"]:visible');
  assert.equal(await trigger.count(), 1);
  assert.ok(await page.locator(".mx-prompts .mx-prompt").first().evaluate(el =>
    getComputedStyle(el).fontSize === getComputedStyle(el.closest(".web-bulletin-row-content")).fontSize));
  await trigger.click();
  await at(page, path + "#notes", dialog + " .mx-answer");
  assert.ok(calls.includes("current"));
  assert.ok(!calls.includes("group_prayers"));
  await page.locator(dialog + " .mx-group-prayers summary").click();
  await at(page, path + "#notes", dialog + " .mx-group-toolbar");
  assert.ok(calls.includes("group_prayers"));
  if (mobile) {
    await page.locator(dialog + " .mx-group-toolbar .mx-primary").click();
    const form = page.locator(dialog + " .mx-group-editor");
    await checkKeyboardWindow(page, form.locator("textarea"), form.locator(".mx-primary"), 520, 94);
    await form.locator("button[type=button]").click();
  }
  await page.goBack();
  await at(page, path + "#sharing", ".mx-note-trigger[aria-expanded=false]");
  assert.equal(await page.locator(".mx-group-toolbar").count(), 0);
  await page.goForward();
  await at(page, path + "#notes", dialog + " .mx-group-prayers:not([open])");
  assert.deepEqual([...new Set(calls)], ["current", "group_prayers"]);
}

async function checkAttendanceHomeWidget(page) {
  const path = "/design-preview?view=member-home";
  const card = page.locator('main nav:has(a[href="/attendance#attendance-stats"])');
  const shortcuts = page.locator('main nav[aria-label="바로가기"], main nav[aria-label="Quick links"]');
  const checkShortcuts = async expected => {
    assert.deepEqual(await shortcuts.locator("a").evaluateAll(links => links.map(link => link.getAttribute("href"))), expected);
    assert.equal(await shortcuts.count(), 1);
    assert.ok(await shortcuts.locator("a").evaluateAll(links => links.every(link => {
      const rect = link.getBoundingClientRect();
      return rect.height >= 44 && rect.width >= 44 && link.scrollWidth <= link.clientWidth + 1;
    })));
    assert.ok(await shortcuts.evaluate(el => el.getBoundingClientRect().top < document.querySelector("#home-agenda-title").getBoundingClientRect().top));
  };
  const edit = page.locator('button[aria-controls="home-options"]');
  const toggle = page.locator("#home-options button").filter({ hasText: /^(출석|Attendance)$/ });
  await visit(page, path + "&state=attendance", 'main nav a[href="/attendance#attendance-members"]');
  assert.equal(await card.locator("a").count(), 4);
  await checkShortcuts(["/attendance#attendance-checklist", "/groups", "/members"]);
  assert.ok(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
  await edit.click();
  assert.equal(await toggle.getAttribute("aria-pressed"), "true");
  await toggle.click();
  await card.waitFor({ state: "hidden" });
  const done = page.locator("#home-options").getByRole("button", { name: /^(완료|Done)$/ });
  await done.click();
  assert.equal(await edit.getAttribute("aria-expanded"), "false");
  assert.ok(await edit.evaluate(button => document.activeElement === button));
  await page.reload();
  await edit.click();
  await page.locator('#home-options button[aria-pressed="false"]').filter({ hasText: /^(출석|Attendance)$/ }).waitFor();
  assert.equal(await card.count(), 0);
  await toggle.click();
  await card.waitFor();
  await toggle.press("Escape");
  assert.equal(await edit.getAttribute("aria-expanded"), "false");
  assert.ok(await edit.evaluate(button => document.activeElement === button));
  await visit(page, path + "&state=attendance-welcome", 'main nav a[href="/attendance#attendance-stats"]');
  assert.equal(await card.locator('a[href="/attendance#attendance-members"]').count(), 0);
  assert.equal(await card.locator('a[href="/attendance?focus=extras"]').count(), 1);
  await checkShortcuts(["/new-family", "/attendance?focus=extras", "/operations/overview"]);
  await visit(page, path, 'button[aria-controls="home-options"]');
  assert.equal(await card.count(), 0);
  await edit.click();
  assert.equal(await toggle.count(), 0);
}

async function checkHomeLists(page) {
  const path = "/design-preview?view=member-home";
  for (const [id, initial, toggled] of [["home-events", 3, 1], ["dashboard-recent-notes-list", 3, 5]]) {
    const title = page.locator(`button[aria-controls="${id}"]`);
    const rows = page.locator(`#${id} > :visible`);
    assert.equal(await title.count(), 1);
    assert.ok(await title.evaluate(el => el.offsetHeight >= 52 && el.offsetWidth === el.parentElement.clientWidth));
    const initiallyExpanded = initial > toggled;
    assert.equal(await title.getAttribute("aria-expanded"), String(initiallyExpanded));
    assert.equal(await rows.count(), initial);
    const extra = page.locator(`#${id} > :nth-child(${Math.max(initial, toggled)})`);
    await title.click({ position: { x: 6, y: 6 } });
    await extra.waitFor({ state: initiallyExpanded ? "hidden" : "visible" });
    assert.equal(await rows.count(), toggled);
    assert.equal(await title.getAttribute("aria-expanded"), String(!initiallyExpanded));
    await title.press("Space");
    await extra.waitFor({ state: initiallyExpanded ? "visible" : "hidden" });
    assert.equal(await rows.count(), initial);
    assert.equal(await title.getAttribute("aria-expanded"), String(initiallyExpanded));
    assert.equal(page.url(), base + path);
  }
  const birthdays = page.locator("#home-birthday-days > li");
  const expand = page.locator('button[aria-controls="home-birthday-days"]');
  assert.equal(await birthdays.count(), 3);
  await expand.press("Enter");
  await birthdays.nth(3).waitFor();
  assert.equal(await expand.getAttribute("aria-expanded"), "true");
  await expand.press("Space");
  await birthdays.nth(3).waitFor({ state: "detached" });
  assert.equal(await expand.getAttribute("aria-expanded"), "false");
}

async function checkCalendarWidget(page, lang) {
  const calendar = page.locator('section[aria-labelledby="home-calendar-title"]');
  const option = page.locator("#home-options button").filter({ hasText: /^(캘린더|Calendar)$/ });
  const toggle = async () => {
    await page.locator('button[aria-controls="home-options"]').click();
    await option.click();
    await page.locator("#home-options button").filter({ hasText: /^(완료|Done)$/ }).click();
  };
  assert.equal(await calendar.count(), 0);
  await toggle();
  await calendar.waitFor();
  await page.reload();
  await calendar.waitFor();
  const next = calendar.getByRole("button", { name: /^(다음 달|Next month)$/ });
  if (lang === "ko") await next.click();
  const day = calendar.locator("button[data-event]").filter({ hasText: /^3$/ });
  await day.click();
  await calendar.locator('time[datetime="2027-01-03"]').waitFor();
  assert.match(await calendar.innerText(), /소그룹실|Small group room/);
  assert.equal(await calendar.getByText(/뉴웨이브 주일 예배|Newave Sunday Worship/).count(), 1);
  assert.equal(await calendar.locator("a").first().getAttribute("href"), "/calendar?date=2027-01-03#calendar-selected-date");
  assert.ok(await day.evaluate(el => {
    const dot = getComputedStyle(el, "::before");
    return dot.content !== "none" && dot.opacity === "1" && parseFloat(dot.width) > 0;
  }));
  await next.click();
  await calendar.locator('a[href="/calendar?date=2027-02-01#calendar-selected-date"]').first().waitFor();
  await calendar.getByRole("button", { name: /^(오늘|Today)$/ }).click();
  await calendar.locator('button[aria-current="date"][aria-pressed="true"]').waitFor();
  await toggle();
  await calendar.waitFor({ state: "detached" });
}

async function checkUpcomingDay(page, lang) {
  const path = "/design-preview?view=member-home";
  const href = "/calendar?date=2027-01-03#calendar-selected-date";
  const link = page.locator(`#home-events a[href="${href}"]`);
  await link.waitFor();
  assert.match(await link.innerText(), lang === "ko" ? /소그룹실/ : /Small group room/);
  assert.ok(await link.evaluate(el => el.offsetHeight >= 44 && el.offsetWidth === el.parentElement.clientWidth));
  await link.press("Enter");
  // A real navigation still goes through the calendar's existing sign-in gate.
  await at(page, href, guest);
  await page.goBack();
  await at(page, path, `#home-events a[href="${href}"]`);
  await visit(page, "/design-preview?view=calendar&state=member&date=2027-01-03#calendar-selected-date",
    '#calendar-selected-date time[datetime="2027-01-03"]');
  assert.equal(await page.locator('#calendar-month button[data-tab-swipe][aria-pressed=true]').innerText(), "3");

  const previous = page.viewportSize();
  const api = base + "/api/member-space";
  const reply = route => route.fulfill({ json: { state: "closed", items: [], groupMembers: [] } });
  await page.route(api, reply);
  try {
    await page.context().addCookies([{ url: base, name: "newavely-text-size", value: "largest" }]);
    await page.setViewportSize({ width: 320, height: 568 });
    for (const [url, selector, count] of [
      [path, "#home-events li > a", 3],
      ["/design-preview?view=member-space&edit=community", ".mx-agenda li > a", 2],
    ]) {
      await visit(page, url, selector);
      await page.evaluate(() => document.fonts.ready);
      const links = page.locator(selector);
      assert.equal(await links.count(), count);
      assert.ok(await links.evaluateAll(rows => rows.every(row => {
        const box = row.getBoundingClientRect();
        const date = row.querySelector("time").dateTime;
        return row.getAttribute("href") === "/calendar?date=" + date + "#calendar-selected-date" &&
          box.width >= 44 && box.height >= 44 && box.left >= 0 && box.right <= innerWidth + 1 &&
          row.scrollWidth <= row.clientWidth + 1;
      })), "Each agenda row must fit and lead to its own day at 200% text");
    }
  } finally {
    await page.unroute(api, reply);
    await page.context().addCookies([{ url: base, name: "newavely-text-size", value: "default" }]);
    await page.setViewportSize(previous);
  }
}

async function checkBrandMark(logo) {
  const mark = await logo.evaluate(async el => {
    // Reduced motion still applies a 1ms transition on theme changes.
    await Promise.all(el.getAnimations().filter(a => a.transitionProperty === "background-color").map(a => a.finished));
    const style = getComputedStyle(el);
    const link = el.parentElement;
    return {
      original: style.maskImage, size: [style.width, style.height],
      ink: style.backgroundColor, theme: document.documentElement.dataset.theme,
      background: getComputedStyle(link).backgroundImage,
      badge: getComputedStyle(link, "::after").maskImage,
    };
  });
  assert.match(mark.original, /newave-icon\.png/);
  assert.deepEqual(mark.size, ["28px", "38px"]);
  assert.equal(mark.badge, "none");
  assert.equal(mark.background, "none");
  assert.equal(mark.ink, mark.theme === "dark" ? "rgb(217, 187, 131)" : "rgb(134, 99, 50)");
}

async function checkSeasonalBrand(page) {
  const metadata = () => page.locator('head link[rel="manifest"], head link[rel="apple-touch-icon"], head meta[name="apple-mobile-web-app-title"]')
    .evaluateAll(nodes => nodes.map(node => node.href || node.content));
  const installed = await metadata();
  assert.ok(installed.includes("Newavely"));
  assert.ok(installed.some(value => value.endsWith("/pwa/newavely-v2-apple-180.png")));
  for (const [date, file] of [
    ["2027-12-25", "chapel.svg"], ["2027-12-31", "dawn.webp"],
    ["2028-01-31", "dawn.webp"], ["2028-02-01", "february.svg"],
    ["2028-02-29", "february.svg"], ["2028-03-15", "march.svg"],
    ["2028-04-16", "garden.svg"], ["2028-04-23", "april.svg"],
    ["2028-05-15", "may.svg"], ["2028-06-15", "june.svg"],
    ["2028-07-15", "july.svg"], ["2028-08-15", "august.svg"],
    ["2028-09-15", "september.svg"], ["2028-10-15", "october.svg"],
    ["2028-11-15", "november.svg"],
  ]) {
    // Simulate a suspended app returning after a boundary without a navigation.
    await page.clock.setFixedTime(new Date(date + "T12:00:00Z"));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await page.locator('header h1 time[datetime="' + date + '"]').waitFor();
    await checkBrandMark(page.locator(".brand-header .newave-logo:visible"));
    const banner = page.locator("main header [data-member] > div");
    const art = await banner.evaluate(el => {
      const active = [...el.querySelectorAll("[data-month]")].find(child => child.getClientRects().length);
      return active ? getComputedStyle(active, "::before").backgroundImage : getComputedStyle(el).backgroundImage;
    });
    assert.ok(art.includes(file), date + " " + art);
    assert.equal(await banner.locator(":scope > div > span:visible").count(), 1, date);
    assert.deepEqual(await metadata(), installed);
  }
}

async function checkJanuaryClearance(page, theme) {
  const original = page.viewportSize();
  const cdp = await page.context().newCDPSession(page);
  try {
    await page.clock.setFixedTime(new Date("2027-01-15T20:00:00Z"));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await page.locator('html[data-theme="' + theme + '"] header time[datetime="2027-01-15"]').waitFor();
    await page.locator(".christmas-foreground").waitFor();
    await page.evaluate(() => document.fonts.ready);
    for (const width of [780, 800]) {
      await page.setViewportSize({ width, height: 360 });
      await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { left: 24, right: 24, bottom: 20 } });
      await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
      const gap = await page.locator("main header [data-member] > div > div > span:visible").evaluate(reference => {
        const shore = document.querySelector(".christmas-foreground").getBoundingClientRect();
        return shore.top - reference.getBoundingClientRect().bottom;
      });
      assert.ok(gap >= 12, theme + " " + width + "px January clearance: " + gap);
    }
  } finally {
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: {} });
    await cdp.detach();
    await page.setViewportSize(original);
  }
}

async function checkHomeGreeting(page, mobile) {
  const date = mobile ? "2026-12-31" : "2027-01-01";
  const initial = "light";
  const other = "dark";
  await page.clock.setFixedTime(new Date(date + "T12:00:00Z"));
  await page.evaluate(firstVisit => {
    localStorage.setItem("newavely-seasonal-personal-v1", "on");
    if (firstVisit) localStorage.removeItem("newavely-theme");
    else localStorage.setItem("newavely-theme", "dark");
  }, mobile);
  const path = "/design-preview?view=member-home";
  const today = 'header h1 time[datetime="' + date + '"]';
  await visit(page, path, today);
  const visibleDate = page.locator(today + ' span[aria-hidden="true"]:visible');
  const fullDate = mobile ? "2026년 12월 31일 목요일" : "Friday, January 1, 2027";
  const check = async theme => {
    const scene = theme === "light" ? "dawn" : "eve";
    await at(page, path, 'html[data-theme="' + theme + '"] ' + today);
    const color = theme === "light" ? "#faf9f6" : "#14161a";
    await page.locator('head meta[name="theme-color"][content="' + color + '"]').waitFor({ state: "attached" });
    assert.equal(await page.locator('meta[name="theme-color"]').count(), 1);
    const banner = page.locator("main header [data-member]");
    const verse = banner.locator("span:visible").filter({ hasText: /사무엘상|이사야|1 Samuel|Isaiah/ });
    assert.match(await verse.innerText(), theme === "light" ? /이사야|Isaiah/ : /사무엘상|1 Samuel/);
    const art = await banner.locator(":scope > div").evaluate(el => getComputedStyle(el).backgroundImage);
    assert.ok(art.includes("/new-year/" + scene + ".webp"), art);
    assert.equal(await page.getByRole("heading", { level: 1, name: fullDate, exact: true }).count(), 1);
    assert.deepEqual(await visibleDate.allTextContents(),
      mobile ? ["12월 31일", "목요일"] : ["Jan 1", "Friday"]);
  };
  await check(initial);
  const logo = page.locator(".brand-header .newave-logo");
  await checkBrandMark(logo);
  await page.locator("#header-menu-button").click();
  await page.locator('.nav-preferences-toggle[aria-expanded="false"]').click();
  for (const theme of [other, initial, other]) {
    await page.locator('[aria-labelledby="nav-theme-label"] button[aria-pressed]').click();
    await check(theme);
    await checkBrandMark(logo);
    if (mobile) await checkBrandMark(page.locator(".nav-overlay-header .newave-logo"));
  }
  await page.reload();
  await check(other);
  if (mobile) {
    await checkJanuaryClearance(page, other);
    await page.clock.setFixedTime(new Date(date + "T12:00:00Z"));
    await page.evaluate(() => window.dispatchEvent(new Event("pageshow")));
  }
  const reopened = await page.context().newPage();
  try {
    await visit(reopened, path, 'html[data-theme="' + other + '"] ' + today);
    await reopened.locator("#header-menu-button").click();
    await reopened.locator(".nav-preferences-toggle").click();
    await reopened.locator('[aria-labelledby="nav-theme-label"] button[aria-pressed]').click();
    await check(initial);
    assert.equal(await page.evaluate(() => localStorage.getItem("newavely-theme")), initial);
  } finally {
    await reopened.close();
  }
  if (mobile) await checkJanuaryClearance(page, initial);
  await checkSeasonalBrand(page);
  await page.clock.setFixedTime(new Date(date + "T12:00:00Z"));
  await page.evaluate(() => localStorage.setItem("newavely-seasonal-personal-v1", "off"));
  await page.reload();
  await at(page, path, 'html[data-new-year="none"] ' + today);
  await checkBrandMark(logo);
  assert.deepEqual(await visibleDate.allTextContents(),
    mobile ? ["12.31", "목요일"] : ["01.01", "Friday"]);
}

async function checkGuestPreferences(page) {
  for (const size of ["small", "default", "large"]) {
    await page.locator("#header-menu-button").click();
    await page.locator(".nav-preferences-toggle").click();
    await page.locator(`.nav-text-size button[data-size="${size}"]`).click();
    const language = page.locator(".nav-tool-language");
    const previous = await language.getAttribute("lang");
    await language.click();
    await page.locator(`.nav-preferences[lang="${previous === "ko" ? "en" : "ko"}"]`).waitFor();
    await page.keyboard.press("Escape");
    await page.locator("#navigation-panel").waitFor({ state: "hidden" });
    await page.evaluate(() => document.fonts.ready);
    // innerWidth includes the scrollbar. A 307px page can overflow a 320px window.
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    assert.equal(overflow, 0, `Guest home after switching from ${previous}, ${size} text`);
  }
}

async function checkCompactEnglish(page) {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.context().addCookies([
    { url: base, name: "newavely-locale", value: "en" },
    { url: base, name: "newavely-text-size", value: "large" },
  ]);
  const checkWidth = async () => {
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), 0, page.url());
  };
  // Native controls can crop the displayed value even when the document fits.
  const checkLabel = async field => {
    const fits = await field.evaluate(el => {
      const style = getComputedStyle(el);
      const canvas = document.createElement("canvas").getContext("2d");
      canvas.font = [style.fontWeight, style.fontSize, style.fontFamily].join(" ");
      const text = el instanceof HTMLSelectElement ? el.selectedOptions[0].text : el.placeholder;
      const arrow = el instanceof HTMLSelectElement && style.appearance !== "none" ? 16 : 0;
      return text.length > 0 && canvas.measureText(text).width + arrow +
        parseFloat(style.paddingLeft) + parseFloat(style.paddingRight) <= el.clientWidth;
    });
    assert.ok(fits, String(field));
  };
  // The preceding home check freezes New Year's Eve. Attendance is rendered
  // with the server's current Pacific date, so use the runner clock here.
  await page.clock.setFixedTime(new Date());
  const attendance = "/design-preview?view=attendance";
  await visit(page, attendance + "&eventId=worship-0", ".attendance-check-toolbar input[aria-label]");
  await checkWidth();
  const toolbar = page.locator(".attendance-check-toolbar").filter({ has: page.getByRole("searchbox", { name: "Find members" }) });
  await checkLabel(toolbar.locator("select"));
  await checkLabel(toolbar.locator("input"));
  await visit(page, attendance + "#attendance-stats", "#attendance-stats + section summary");
  await page.locator("summary").filter({ hasText: /Filters/ }).first().click();
  await checkWidth();
  await checkLabel(page.getByRole("combobox", { name: "Show members" }));

  await visit(page, "/design-preview?view=public-links&state=admin", ".collection-heading button.action-icon");
  await checkWidth();
  // Restore the seasonal fixture for setlist controls above the waterfront.
  await page.clock.setFixedTime(new Date("2026-12-31T12:00:00Z"));
  await visit(page, "/worship/preview?team=music&view=team", "#worship-music-heading");
  await page.getByRole("button", { name: /Edit confirmed setlist/ }).click();
  await page.locator(".christmas-foreground").waitFor();
  await checkLabel(page.getByRole("combobox", { name: "Song of Response", exact: true }));
  await page.evaluate(() => window.scrollTo({ top: 930, behavior: "instant" }));
  await checkWidth();
  const confirm = page.getByRole("button", { name: "Confirm setlist" });
  await confirm.waitFor();
  const clearance = await confirm.evaluate(button => {
    const box = button.getBoundingClientRect();
    return box.top >= 0 && box.bottom <= document.querySelector(".christmas-foreground").getBoundingClientRect().top;
  });
  assert.ok(clearance, "Seasonal art must clear the entire setlist button");
}

async function checkCompactHome(page) {
  await page.setViewportSize({ width: 320, height: 568 });
  await page.clock.setFixedTime(new Date("2026-12-31T12:00:00Z"));
  await page.evaluate(() => localStorage.setItem("newavely-seasonal-personal-v1", "on"));
  await page.context().addCookies([{ url: base, name: "newavely-text-size", value: "large" }]);
  for (const path of ["/", "/design-preview?view=member-home"]) {
    const link = 'main a[href="/bulletin"][data-month="12"]';
    await visit(page, path, link);
    await page.locator(".christmas-foreground").waitFor();
    await page.evaluate(() => document.fonts.ready);
    // Measure before focusing the link. Browser auto-scroll would mask a collision.
    const clearance = await page.locator(link).evaluate(el =>
      document.querySelector(".christmas-foreground").getBoundingClientRect().top - el.getBoundingClientRect().bottom);
    assert.equal(await page.evaluate(() => scrollY), 0);
    assert.ok(clearance >= 8, `${path} has only ${clearance}px above the waterfront`);
    if (path === "/") await checkGuestPreferences(page);
  }
  await page.locator("#header-menu-button").click();
  await page.locator(".nav-preferences-toggle").click();
  const language = page.locator(".nav-tool-language");
  for (let i = 0; i < 2; i++) {
    await language.click();
    const fits = await page.locator(".nav-preferences").evaluate(el =>
      [...el.querySelectorAll("button, select, .nav-preference")].every(control => {
        const r = control.getBoundingClientRect();
        return r.width >= 44 && r.height >= 44 && r.left >= 0 && r.right <= innerWidth &&
          r.bottom <= innerHeight && control.scrollWidth <= control.clientWidth + 1;
      }));
    assert.ok(fits, "Preferences must fit after switching languages");
  }
  await page.keyboard.press("Escape");
}

async function checkWorshipMaterialDownloads(page, mobile) {
  const response = await page.goto(base + "/worship/preview?ready=1&team=service&first=1");
  assert.equal(response.status(), 200);
  const hub = page.locator("#worship-material-files");
  await hub.waitFor();
  const headings = await hub.locator("h3").allTextContents();
  assert.deepEqual(headings, mobile
    ? ["설교 자료", "찬양 텍스트", "광고 슬라이드", "광고 영상"]
    : ["Sermon materials", "Worship lyrics", "Announcement slides", "Announcement video"]);
  const details = hub.locator("#worship-song-files details");
  const summary = details.locator("summary");
  const zip = hub.locator("#worship-song-files header button");
  assert.ok(await zip.isVisible());
  assert.equal(await details.getAttribute("open"), null);
  await page.evaluate(() => document.fonts.ready);
  const layout = await hub.evaluate(el => {
    const prep = el.parentElement.querySelector(":scope > [data-worship-tasks]");
    const roster = el.parentElement.querySelector(':scope > [aria-labelledby="ministry-roster-title"]');
    const a = el.getBoundingClientRect();
    const b = prep.getBoundingClientRect();
    return { widthFits: document.documentElement.scrollWidth <= document.documentElement.clientWidth + 1,
      target: el.querySelector("summary").getBoundingClientRect().height,
      afterTasks: !!roster && roster.getBoundingClientRect().top >= Math.max(a.bottom, b.bottom) - 1,
      above: a.bottom <= b.top + 1, alongside: a.left > b.right };
  });
  assert.ok(layout.afterTasks, "Team roster must follow materials and preparation tasks");
  assert.ok(layout.widthFits, "Material hub must fit viewport");
  assert.ok(layout.target >= 44, "Disclosure must have a 44px touch target");
  assert.ok(mobile ? layout.above : layout.alongside, "Material hub must precede tasks on mobile and sit alongside on desktop");
  await summary.click();
  assert.notEqual(await details.getAttribute("open"), null);
  assert.equal(await details.locator("ol li").count(), 5);
  await summary.click();
  assert.equal(await details.getAttribute("open"), null);
  console.log("Service material downloads passed:", page.viewportSize().width, mobile ? "ko" : "en");
}

async function checkGuestLandscapeHelp(page) {
  await page.clock.setFixedTime(new Date("2027-12-31T12:00:00Z"));
  const help = page.locator('.mx-guest-title button[aria-controls="page-help"]:enabled');
  const verse = page.locator(".mx-cover-guest span:visible").filter({ hasText: /사무엘상|이사야|1 Samuel|Isaiah/ });
  for (const [width, height, season] of [[844, 390, "on"], [568, 320, "on"], [781, 362, "off"]]) {
    await page.setViewportSize({ width, height });
    await page.evaluate(value => localStorage.setItem("newavely-seasonal-personal-v1", value), season);
    await visit(page, "/", guest);
    await help.waitFor();
    await page.evaluate(() => document.fonts.ready);
    assert.equal(await verse.count(), season === "on" ? 1 : 0);
    // A locator click scrolls automatically. Check the initial viewport before interacting.
    const reachable = await help.evaluate(button => {
      const r = button.getBoundingClientRect();
      const title = button.closest("h1").getBoundingClientRect();
      return scrollY === 0 && r.width >= 44 && r.height >= 44 &&
        Math.abs(title.right - r.right) <= 1 && title.top >= 0 && title.bottom <= innerHeight &&
        r.left >= 0 && r.right <= innerWidth && r.top >= 0 && r.bottom <= innerHeight &&
        button.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    });
    assert.ok(reachable, `Guest help needs scrolling at ${width}×${height} with season ${season}`);
    await help.click();
    await page.locator("#page-help:modal").waitFor();
    await page.locator("#page-help header button").click();
    await page.locator("#page-help").waitFor({ state: "hidden" });
    assert.equal(await page.evaluate(() => scrollY), 0);
  }
}

await withRoutingServer(async () => {
  const browser = await chromium.launch(process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE, args: ["--no-sandbox", "--disable-dev-shm-usage"] } : { channel: "chrome" });
  try {
    await checkMobilePngUpload(browser);
    await checkMobilePngProof(browser);
    await checkMobileHelp(browser);
    await checkHomeCalendarLayout(browser);
    await checkRecordsReturn(browser);
    await checkPageReturn(browser);
    await checkCompactFilters(browser);
    await checkP3CompactTargets(browser);
    await checkP9MobileLayout(browser);
    await checkProfileNames(browser);
    await checkLegacyPwa(browser);
    for (const [viewport, lang] of [[mobileViewports.standard, "ko"], [{ width: 1280, height: 844 }, "en"]]) {
      const mobile = viewport === mobileViewports.standard;
      const context = await browser.newContext({ viewport, reducedMotion: "reduce", serviceWorkers: "block" });
      const page = await context.newPage();
      context.setDefaultTimeout(15000);
      context.setDefaultNavigationTimeout(45000);
      await context.addCookies([{ url: base, name: "newavely-locale", value: lang }]);
      const errors = [];
      page.on("pageerror", e => errors.push(e.message));
      page.on("response", response => {
        if (response.status() >= 500) errors.push(response.status() + " " + new URL(response.url()).pathname);
      });
      await context.route("**/*", route => new URL(route.request().url()).origin === base ? route.continue() : route.abort());
      try {
        if (mobile) await checkDestinations(page);
        await checkBulletinImagePreview(page, lang);
        await checkReader(page, mobile);
        await checkBulletinCalendarKeyboard(page);
        await checkMediaLoading(page, mobile);
        if (mobile) {
          await checkDock(page);
          await checkPersistentDock(page);
        } else await checkPinnedSidebar(page);
        await checkGroupListReturn(page);
        await checkWorkspaceTabs(page);
        await checkGraduationDraft(page);
        await checkSharedWorshipPreview(page, mobile);
        await checkWorshipMaterialDownloads(page, mobile);
        await checkMyCues(page);
        await checkCueDraftPreview(page, mobile);
        await checkSavedRosterProposal(page, mobile);
        await checkGreetingDraft(page);
        await checkAnnouncementOrder(page);
        await checkBirthdayDraft(page);
        await checkSlideDrag(page);
        await checkSampleSlideArchive(page);
        await checkPlannerRates(page);
        await checkAttendanceDeleteVisibility(page);
        await checkAttendanceByMember(page);
        await checkPrayerArchiveSearch(page);
        await checkGroupPrayerRefresh(page);
        await checkVisitHistory(page);
        await checkMemberNotes(page, mobile);
        await checkMemberCards(page);
        if (mobile) {
          await checkAttendanceCard(page);
          await checkRotation(page);
          await checkKeyboardReturn(page);
          await visit(page, "/design-preview?view=profile", ".self-profile-heading button");
          await page.locator(".self-profile-heading button").first().click();
          const form = page.locator(".self-profile-info .management-form").first();
          const memo = form.locator("textarea[name=notes]");
          const save = form.locator("button[type=submit]");
          await checkKeyboardWindow(page, memo, save, 390, 502);
          await checkKeyboardWindow(page, memo, save, 390, 360, true);
        }
        await checkHomeGreeting(page, mobile);
        await checkHomeLists(page);
        await checkCalendarWidget(page, lang);
        await checkUpcomingDay(page, lang);
        await checkAttendanceHomeWidget(page);
        await checkGuestLandscapeHelp(page);
        await checkCompactHome(page);
        if (mobile) await checkCompactEnglish(page);
        assert.deepEqual(errors, []);
        console.log("Routing passed:", viewport, lang);
      } catch (error) {
        console.error("Routing failed:", viewport, lang, page.url(), errors);
        throw error;
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser.close();
  }
});
