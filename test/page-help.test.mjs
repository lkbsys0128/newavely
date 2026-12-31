import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import test from "node:test";
import React, { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const app = appModuleLoader();
const { pageHelp } = app("src/lib/page-help.ts");
const { getVisibleNavItems } = app("src/lib/navigation.ts");
const { worshipTeamIds } = app("src/lib/worship-workspaces.ts");
const owner = getVisibleNavItems("owner", [], true);
const member = getVisibleNavItems("member", [], true);
const guest = getVisibleNavItems(null, [], true);
function help(route, items = member, signedIn = true, mode) {
  const url = new URL(route, "https://example.org");
  return pageHelp(url.pathname, url.searchParams, items, signedIn, mode);
}

test("every app page and team has concise bilingual help, separate from onboarding", () => {
  const routes = readdirSync("src/app", { recursive: true })
    .filter(file => /(^|\/)page\.tsx$/.test(file) && !file.startsWith("design-preview/"))
    .map(file => ("/" + file).replace(/\/page\.tsx$/, "").replace("/[[...page]]", "")
      .replace("[id]", "private-id").replace("[date]", "2026-12-27").replace("[team]", "music") || "/");
  routes.push("/space/notes", "/space/prayers", "/space/rotations", "/space/attendance", ...worshipTeamIds.flatMap(team =>
    ["/worship/teams/" + team, "/ministry/" + team]));
  for (const path of routes) {
    const topic = help(path, owner);
    assert.notEqual(topic, help("/", guest, false), path);
    for (const locale of ["ko", "en"]) {
      const { title, tips } = topic(locale);
      assert.ok(title && tips.length >= 2 && tips.length <= 3, path);
      assert.equal(new Set(tips.map(t => t.label)).size, tips.length);
      for (const { label, text } of tips) {
        assert.ok(label && text, path);
        assert.equal(/[가-힣]/.test(label + text), locale === "ko", path);
        assert.doesNotMatch(text, /private-id/);
      }
    }
  }
});

test("home, access and subpage help follow the available view", () => {
  assert.equal(help("/", guest, false)("ko").title, "처음 이용하기");
  assert.equal(help("/", guest)("ko").title, "교적 연결");
  assert.equal(help("/")("ko").title, "홈");
  assert.equal(help("/design-preview?view=member-home", guest, false), help("/"));
  assert.equal(help("/design-preview?view=member-bulletin", guest, false), help("/bulletin"));
  assert.equal(help("/design-preview?view=web-bulletin", guest, false), help("/bulletin"));
  assert.match(help("/guide")("ko").tips[1].text, /오른쪽 아래 물음표/);
  assert.match(help("/guide")("en").tips[1].text, /question mark at the bottom right/);
  assert.equal(help("/permissions")("ko").title, "내 권한·요청");
  assert.equal(help("/permissions", owner)("ko").title, "권한 관리");
  for (const [route, title] of [
    ["/members/a", "멤버 상세"], ["/community?kind=group", "나의 순"],
    ["/community?prayer=a", "기도제목 나눔"], ["/community?attendance=a", "기도회 출석"],
    ["/worship?task=script", "사회자 대본"], ["/worship?task=sermon", "설교 원문"],
    ["/worship/teams/music?task=music", "찬양 콘티"], ["/worship/teams/service", "예배운영팀"],
    ["/worship/teams/service?task=adSlides", "광고 슬라이드"], ["/worship/preview?team=service", "예배운영팀"],
    ["/bulletin?worshipSync=1", "주보 동기화"],
  ]) assert.equal(help(route, owner)("ko").title, title);
});

test("editor and approval instructions follow the displayed controls, never URL role claims", () => {
  const tips = (url, mode) => help(url, owner, true, mode)("ko").tips.map(t => t.label).join();
  for (const [route, edit] of [["/worship?task=script", "대본 작성"], ["/worship/teams/music", "콘티 편집"]]) {
    assert.ok(!tips(route).includes(edit));
    assert.ok(tips(route, "edit").includes(edit));
  }
  assert.match(tips("/worship"), /먼저 할 일/);
  assert.match(tips("/worship/teams/service", "edit"), /상태 변경/);
  assert.doesNotMatch(tips("/worship/teams/service"), /상태 변경/);
  const ads = "/worship/announcements?role=owner&mode=approve";
  assert.doesNotMatch(tips(ads), /광고 확정|초안 저장/);
  assert.doesNotMatch(tips(ads, "edit"), /광고 확정/);
  assert.match(tips(ads, "share"), /검토 요청/);
  assert.match(tips(ads, "approve"), /광고 확정/);
});

test("a late heading keeps the server button disabled for hydration even when help registered first", () => {
  const action = { toggle() {} };
  const loadApp = appModuleLoader({ mocks: {
    react: { ...React, useContext: () => action },
    "./language-provider": { useLanguage: () => ({ locale: "ko" }) },
  } });
  const { TitleHelp } = loadApp("src/components/page-help-button.tsx");
  const $ = load(renderToStaticMarkup(createElement(TitleHelp)));
  assert.equal($("button[aria-controls=page-help]:disabled").length, 1);
});

test("one named help dialog links to the first visit guide without linking to itself", () => {
  let path = "/prayer-request";
  const loadApp = appModuleLoader({ mocks: {
    "next/navigation": { usePathname: () => path, useSearchParams: () => new URLSearchParams() },
    "./language-provider": { useLanguage: () => ({ locale: "ko", t: id => id }) },
  } });
  const { PageHelp } = loadApp("src/components/page-help.tsx");
  const { PageHelpProvider, TitleHelp } = loadApp("src/components/page-help-button.tsx");
  const render = () => load(renderToStaticMarkup(createElement(PageHelpProvider, null,
    createElement("h1", null, "Title", createElement(TitleHelp)),
    createElement(PageHelp, { items: guest, signedIn: false, closeMenu() {} }),
  )));
  const $ = render();
  assert.equal($("button[aria-controls=page-help]").length, 1);
  assert.equal($("h1 button[aria-controls=page-help]").text(), "");
  assert.equal($("h1 button[aria-controls=page-help]").attr("aria-label"), "사용법");
  assert.equal($("button[aria-controls=page-help] svg[aria-hidden=true]").length, 1);
  assert.equal($("button[aria-controls=page-help]").attr("aria-haspopup"), "dialog");
  assert.equal($("dialog#page-help h2").text(), "중보기도 요청 사용법");
  assert.equal($("dialog a").attr("href"), "/guide");
  assert.equal($("dialog button").attr("aria-label"), "close");
  assert.equal($("dialog form").length, 0);
  path = "/guide";
  assert.equal(render()("dialog a").length, 0);
});
