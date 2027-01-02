import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { publicPages, spacePages, gatedPages, redirects } from "../scripts/routing-cases.mjs";

const load = appModuleLoader();
const { getVisibleNavItems, getActiveNavHref } = load("src/lib/navigation.ts");
const { roles } = load("src/lib/rbac.ts");
const { individualKeys } = load("src/lib/permission-center.ts");
const { worshipTeamIds, worshipTeamHomeHref, ministryTeamHref, tasksForWorshipView, worshipHref } = load("src/lib/worship-workspaces.ts");
const { noteArchivePath, noteHistoryKinds } = load("src/lib/member-space.ts");
const { bulletinTabFromHash } = load("src/lib/bulletin-tabs.ts");

const pages = new Set(globSync("src/app/**/page.tsx").map(file => file.slice("src/app".length, -"/page.tsx".length) || "/"));
const handlers = new Set(globSync("src/app/**/route.ts").map(file => file.slice("src/app".length, -"/route.ts".length)));
const previews = new Set([
  "/design-preview", "/design-preview/data-error", "/design-preview/seasonal", "/design-preview/sign-out",
  "/week-preview", "/worship/preview/praise", "/feedback/preview", "/worship/preview", "/worship/preview/announcements", "/worship/preview/bulletin-sync",
]);
const paths = [...Object.keys(publicPages), ...spacePages, ...gatedPages, ...Object.keys(redirects)];

// Match concrete pages first, including the archived sermon with its own static route.
function pageFor(path) {
  if (pages.has(path)) return path;
  if (/^\/space(?:\/(?:notes|prayers|attendance|rotations))?$/.test(path)) return "/space/[[...page]]";
  if (/^\/members\/[^/]+$/.test(path)) return "/members/[id]";
  if (/^\/bulletin\/sermon\/\d{4}-\d{2}-\d{2}$/.test(path)) return "/bulletin/sermon/[date]";
  for (const team of worshipTeamIds) {
    if (path === "/ministry/" + team) return "/ministry/[team]";
    if (path === "/worship/teams/" + team) return "/worship/teams/[team]";
  }
}

function destination(href) {
  const { pathname, hash } = new URL(href, "https://test.invalid");
  if (pathname === "/bulletin" && hash && hash !== "#worship-bulletin-sync" && !bulletinTabFromHash(hash)) return false;
  return pages.has(pageFor(pathname)) || handlers.has(pathname);
}

test("every non-preview App Router page has an explicit browser case", () => {
  const covered = new Set(paths.map(path => pageFor(path.split("?")[0])));
  assert.deepEqual([...pages].filter(path => !previews.has(path) && !covered.has(path)), []);
  for (const path of paths) assert.ok(destination(path), path);
  for (const path of ["/unknown", "/space/unknown", "/space/notes/extra", "/bulletin#old", "/worship/teams/typo"]) {
    assert.equal(destination(path), false, path);
  }
  const manifest = JSON.parse(readFileSync("src/app/manifest.webmanifest", "utf8"));
  assert.equal(pageFor(manifest.start_url), "/");
});

// Only infer paths where the route itself is known. Dynamic team links are exercised below.
function* literalLinks(node) {
  if (!node) return;
  if (ts.isStringLiteralLike(node)) yield node.text;
  if (ts.isJsxExpression(node) || ts.isParenthesizedExpression(node)) yield* literalLinks(node.expression);
  if (ts.isConditionalExpression(node)) {
    yield* literalLinks(node.whenTrue);
    yield* literalLinks(node.whenFalse);
  }
  if (ts.isTemplateExpression(node)) {
    const prefix = node.head.text;
    if (prefix === "/members/" || prefix.includes("?")) {
      yield prefix + node.templateSpans.map(span => "fixture" + span.literal.text).join("");
    }
  }
}

test("internal hrefs, redirects, router calls and fetch targets match the route tree", t => {
  const checked = new Set();
  const broken = [];
  const calls = new Set(["redirect", "permanentRedirect", "router.push", "router.replace", "fetch",
    "location.assign", "location.replace", "window.location.assign", "window.location.replace"]);
  for (const file of globSync("src/**/*.{ts,tsx}")) {
    const tree = ts.createSourceFile(file, readFileSync(file, "utf8"), ts.ScriptTarget.Latest, true);
    function visit(node) {
      let target;
      if ((ts.isJsxAttribute(node) || ts.isPropertyAssignment(node)) && node.name.getText(tree) === "href") {
        target = node.initializer;
      } else if (ts.isCallExpression(node) && calls.has(node.expression.getText(tree))) {
        target = node.arguments[0];
      }
      if (target) {
        for (const href of literalLinks(target)) {
          if (!href.startsWith("/") || href.startsWith("//")) continue;
          checked.add(href);
          if (!destination(href)) {
            const { line } = tree.getLineAndCharacterOfPosition(target.getStart(tree));
            broken.push(file + ":" + (line + 1) + " " + href);
          }
        }
      }
      ts.forEachChild(node, visit);
    }
    visit(tree);
  }
  t.diagnostic(checked.size + " distinct internal links");
  assert.ok(checked.has("/bulletin") && checked.has("/members/fixture"));
  assert.deepEqual(broken, []);
});

test("guest, seven roles, individual grants and feature flags resolve to active menu destinations", () => {
  for (const enabled of [false, true]) {
    for (const role of [null, ...roles]) {
      for (const grants of [[], ...individualKeys.map(key => [key])]) {
        const items = getVisibleNavItems(role, grants, enabled);
        const links = items.map(item => item.href);
        assert.equal(new Set(links).size, links.length);
        for (const href of links) {
          assert.ok(destination(href), href);
          assert.equal(getActiveNavHref(href, items), href);
        }
        assert.equal(links.includes("/space"), enabled);
        assert.equal(links.includes("/community"), enabled);
        assert.equal(getActiveNavHref("/space/notes", items), enabled ? "/space" : "");
        assert.equal(getActiveNavHref("/bulletin/sermon/2026-12-27", items), "/bulletin");
        assert.equal(getActiveNavHref("/bulletins", items), "");
        if (!role) assert.ok(items.every(item => item.public));
      }
    }
  }
});

test("team destinations preserve Sunday, task and the correct workspace", () => {
  const day = "2026-12-27";
  for (const team of worshipTeamIds) {
    const home = worshipTeamHomeHref(team, day);
    const tasks = tasksForWorshipView(team);
    assert.equal(home, (tasks.length ? "/worship/teams/" : "/ministry/") + team + "?date=" + day);
    assert.ok(destination(home) && destination(ministryTeamHref(team)));
    for (const task of tasks) {
      const href = worshipHref({ team, task }, day);
      assert.ok(destination(href), href);
      const params = new URL(href, "https://test.invalid").searchParams;
      assert.equal(params.get("date"), day);
      assert.equal(params.get("task"), task);
    }
  }
});

test("successful sign-in consumes and restores valid note and community routes exactly once", async () => {
  const jar = new Map();
  const { GET } = appModuleLoader({ mocks: {
    "next/server": { NextResponse: { redirect: url => url.href } },
    "next/headers": { cookies: async () => jar },
    "@/lib/supabase/server": { createClient: async () => ({ auth: {
      exchangeCodeForSession: async () => ({ error: null }),
    } }) },
  } })("src/app/auth/callback/route.ts");
  const origin = "https://test.invalid";
  const callback = () => GET(new Request(origin + "/auth/callback?code=fixture"));
  for (const path of [...spacePages, ...noteHistoryKinds.map(noteArchivePath), "/bulletin?date=2026-12-27#notes", "/prayer#notes"]) {
    jar.set("newavely-return", { value: path });
    assert.equal(await callback(), origin + path);
    assert.equal(jar.has("newavely-return"), false);
    assert.ok(destination(path), path);
  }
  assert.equal(await callback(), origin + "/");
  for (const path of ["//example.org", "/space/rotations?kind=qt&next=/members", "/space/notes?kind=sermon&next=/members", "/community?kind=other", "/space/unknown"]) {
    jar.set("newavely-return", { value: path });
    assert.equal(await callback(), origin + "/");
  }
});

test("disabled member routes and unknown archive subpages stop before private reads", async () => {
  for (const enabled of [false, true]) {
    const app = appModuleLoader({ mocks: {
      "next/navigation": { notFound: () => { throw new Error("not-found"); } },
      "@/lib/supabase/member-space": { spaceEnabled: enabled, spaceViewer: () => assert.fail("unexpected viewer read") },
      "@/components/member-space/pages": {}, "@/components/public-weekly-edition": {},
      "@/lib/supabase/data": {}, "@/lib/supabase/request-auth": {},
    } });
    const space = app("src/app/space/[[...page]]/page.tsx").default;
    for (const page of [["missing"], ["notes", "extra"], ...(!enabled ? [[], ["notes"]] : [])]) {
      await assert.rejects(space({ params: { page }, searchParams: {} }), /not-found/);
    }
    if (!enabled) await assert.rejects(app("src/app/community/page.tsx").default({ searchParams: {} }), /not-found/);
  }
});
test("notification and widget deep links select only a known rotation tab", async () => {
  const app = appModuleLoader({ mocks: {
    "@/lib/supabase/member-space": { spaceEnabled: true, spaceViewer: () => "guest" },
    "@/components/member-space/pages": { SpacePage: () => null },
  } });
  const space = app("src/app/space/[[...page]]/page.tsx").default;
  const { inboxDestination } = app("src/lib/inbox.ts");
  for (const kind of ["qt", "prayer"]) {
    for (const suffix of ["Turn", "TurnChanged", "TurnRequest", "TurnDeclined"]) {
      const { href } = inboxDestination({ kind: kind + suffix });
      assert.equal(href, "/space/rotations?kind=" + kind);
      const element = await space({ params: { page: ["rotations"] }, searchParams: { kind } });
      assert.equal(element.props.kind, kind);
    }
  }
  const unknown = await space({ params: { page: ["rotations"] }, searchParams: { kind: "anything" } });
  assert.equal(unknown.props.kind, undefined);
});
