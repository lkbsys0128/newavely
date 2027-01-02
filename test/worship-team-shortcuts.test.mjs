import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as html } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const day = "2027-01-03";
const load = appModuleLoader({ mocks: {
  "next/link": ({ children, href }) => createElement("a", { href }, children),
  "@/components/language-provider": { useLanguage: () => ({ locale: "ko", t: key => key }) },
  "@/lib/worship-materials": {},
  "@/lib/weekly-worship": { isSunday: value => value === day },
  "@/lib/worship-progress": {},
  "@/lib/worship-workspaces": {},
  "./task-progress": {},
  "./prep-sections": {},
} });
const { WorshipTeamShortcuts } = load("src/app/worship/worship-overview.tsx");
const render = props => html(renderToStaticMarkup(createElement(WorshipTeamShortcuts, props)));

test("small groups team material opens the sermon library even when a Sunday is selected", () => {
  for (const selected of [undefined, day]) {
    const $ = render({ team: "groups", shortcuts: ["/sermons", "/calendar", "/groups", "/attendance"], day: selected });
    assert.equal($("a").filter((_, a) => $(a).text() === "pdfGroup").attr("href"), "/sermons");
    assert.equal($("a[href^='/sermons?']").length, 0);
    assert.equal($("a").filter((_, a) => $(a).text() === "calendar").attr("href"), selected ? "/calendar?date=" + day : "/calendar");
    assert.equal($("a[href='/groups']").length, 1);
    assert.equal($("a[href='/attendance']").length, 1);
  }
});

test("team material link stays permission-filtered and unrelated shortcuts are unchanged", () => {
  const groups = render({ team: "groups", shortcuts: ["/calendar"], day });
  assert.equal(groups("a[href^='/sermons']").length, 0);
  const welcome = render({ team: "welcome", shortcuts: ["/attendance"], day });
  assert.equal(welcome("a").attr("href"), "/attendance?focus=extras#attendance-extra-entry");
});
