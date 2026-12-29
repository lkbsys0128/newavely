import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

test("the common auth gate renders the current guest cover without invoking protected page content", () => {
  let reads = 0;
  let protectedRenders = 0;
  const { AppPageGate } = appModuleLoader({ mocks: {
    "@/components/member-space/navigation": {
      GuestCover: ({ edition }) => createElement("section", { className: "mx-cover-guest" }, edition, createElement("div", { id: "sign-in" })),
    },
    "@/components/public-weekly-edition": {
      PublicWeeklyEdition: () => { reads++; return createElement("article", { "data-testid": "public-edition" }); },
    },
    "@/components/weekly-edition": { WeeklyEditionLink: () => null },
    "@/components/error-panel": { ErrorPanel: () => createElement("div", { "data-testid": "error" }) },
    "@/components/onboarding-panel": { OnboardingPanel: () => createElement("div", { "data-testid": "onboarding" }) },
    "@/components/setup-panel": { SetupPanel: () => createElement("div", { "data-testid": "setup" }) },
    "@/lib/member-link-requests": { isActionableLinkRequest: () => false },
    "@/lib/rbac": { hasPermission: () => false },
  } })("src/components/app-page-gate.tsx");
  const children = () => { protectedRenders++; return createElement("div", { "data-testid": "private-content" }); };
  const render = data => load(renderToStaticMarkup(createElement(AppPageGate, { data, children })));
  const guest = render({ status: "auth" });
  assert.equal(guest("main > .mx-cover-guest").length, 1);
  assert.equal(guest(".mx-cover-guest [data-testid='public-edition']").length, 1);
  assert.equal(guest("#sign-in").length, 1);
  assert.equal(guest("[data-testid='private-content']").length, 0);
  assert.equal(protectedRenders, 0);
  assert.equal(reads, 1);

  // Pending, error and setup states remain unchanged and never render private content.
  for (const status of ["onboarding", "error", "setup"]) {
    const page = render({ status, user: {}, memberLinkRequests: [] });
    assert.equal(page("[data-testid='" + status + "']").length, 1);
    assert.equal(page(".mx-cover-guest").length, 0);
    assert.equal(page("[data-testid='private-content']").length, 0);
  }
  const ready = render({ status: "ready", user: { role: "member" } });
  assert.equal(ready("[data-testid='private-content']").length, 1);
  assert.equal(ready(".mx-cover-guest").length, 0);
  assert.equal(protectedRenders, 1);
  assert.equal(reads, 1);
});
