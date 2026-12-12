import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const { tabSwipeTarget, tabSlideDirection, tabDragOffset } = loadTsModule("../src/lib/tab-transition.ts");
const ids = ["first", "middle", "last"];

test("tab swipe follows order without wrapping or opening non-navigation views", () => {
  assert.equal(tabSwipeTarget(ids, "first", -90, 10, 200), "middle");
  assert.equal(tabSwipeTarget(ids, "last", 90, 10, 200), "middle");
  assert.equal(tabSwipeTarget(ids, "first", 90, 0, 200), null);
  assert.equal(tabSwipeTarget(ids, "last", -90, 0, 200), null);
  assert.equal(tabSwipeTarget(ids, "editor", -90, 0, 200), null);
});

test("short, vertical, diagonal, and slow gestures do not switch tabs", () => {
  for (const [dx, dy, elapsed] of [[30, 0, 200], [80, 100, 200], [90, 60, 200], [90, 0, 900], [90, 0, -1]]) {
    assert.equal(tabSwipeTarget(ids, "middle", dx, dy, elapsed), null);
  }
});

test("slide direction supports backward navigation and skips unknown views", () => {
  assert.equal(tabSlideDirection(ids, "first", "last"), 1);
  assert.equal(tabSlideDirection(ids, "last", "first"), -1);
  assert.equal(tabSlideDirection(ids, "middle", "middle"), 0);
  assert.equal(tabSlideDirection(ids, "editor", "first"), 0);
});

test("tab surfaces retain mounted children and protect controls, nested swipes, and reduced motion", () => {
  const source = readFileSync(new URL("../src/components/tab-transition.tsx", import.meta.url), "utf8");
  assert.match(source, /prefers-reduced-motion: reduce/);
  assert.match(source, /animation\?\.cancel\(\)/);
  assert.match(source, /"touchcancel"/);
  assert.match(source, /blocksSwipe/);
  assert.match(source, /scrollWidth > node.clientWidth/);
  assert.match(source, /data-no-tab-swipe/);
  assert.doesNotMatch(source, /key=\{active\}/);
  const page = readFileSync(new URL("../src/components/page-views.tsx", import.meta.url), "utf8");
  assert.match(page, /hidden=\{active !== view\}/);
  assert.match(page, /navigationViews.map\(view => view.id\)/);
});

test("slow deliberate drags commit by distance while boundary drags have bounded resistance", () => {
  assert.equal(tabSwipeTarget(ids, "first", -120, 5, 2000, 390), "middle");
  assert.equal(tabSwipeTarget(ids, "first", -70, 5, 2000, 390), null);
  assert.equal(tabDragOffset(ids, "first", -120, 390), -120);
  assert.equal(tabDragOffset(ids, "first", 200, 390), 36);
  assert.equal(tabDragOffset(ids, "last", -200, 390), -36);
  assert.equal(tabDragOffset(ids, "missing", -200, 390), 0);
  assert.equal(tabDragOffset(ids, "first", -1000, 390), -331.5);
});
