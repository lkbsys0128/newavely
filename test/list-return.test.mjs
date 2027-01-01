import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

function setup() {
  const location = { pathname: "/members", search: "", origin: "https://test.invalid" };
  let now = 100;
  const frames = [];
  const scrolls = [];
  const effects = [];
  const window = { scrollY: 285, scrollTo: options => scrolls.push(options.top) };
  const lib = appModuleLoader({
    globals: { window, location, Date: { now: () => now },
      requestAnimationFrame: fn => frames.push(fn), cancelAnimationFrame() {} },
    mocks: { react: { useState: init => [init()], useLayoutEffect: fn => effects.push(fn) } },
  })("src/lib/list-return.ts");
  return {
    ...lib, location, scrolls,
    advance(ms) { now += ms; },
    route(pathname, search = "") {
      Object.assign(location, { pathname, search });
      lib.retainListReturn(pathname, search.slice(1));
    },
    commit() {
      for (const effect of effects.splice(0)) effect();
      while (frames.length) frames.shift()();
    },
  };
}

test("return preserves only the previous list controls and restores its scroll once", () => {
  const s = setup();
  const filters = { query: "synthetic term", groupId: "g-2", showInactive: true };
  s.useListReturn("account:admin", "members").remember("/members/fixture#custom-fields", filters);
  s.route("/members/fixture");
  // Simulate the list mounting again before the root transition effect.
  s.location.pathname = "/members";
  assert.deepEqual(s.useListReturn("account:admin", "members").restored, filters);
  s.commit();
  assert.deepEqual(s.scrolls, [285]);
  assert.equal(s.useListReturn("account:admin", "members").restored, undefined);
});

test("no restore for a different account, route, list, expired snapshot, or sign-out", () => {
  const s = setup();
  const save = () => s.useListReturn("account:admin", "members").remember("/members/fixture", { query: "sample" });
  save();
  assert.equal(s.useListReturn("another:admin", "members").restored, undefined);
  assert.equal(s.useListReturn("account:admin", "groups").restored, undefined);
  s.route("/members/fixture");
  s.route("/calendar");
  s.route("/members");
  assert.equal(s.useListReturn("account:admin", "members").restored, undefined);
  save();
  s.advance(600001);
  assert.equal(s.useListReturn("account:admin", "members").restored, undefined);
  save();
  s.clearListReturn();
  assert.equal(s.useListReturn("account:admin", "members").restored, undefined);
});
