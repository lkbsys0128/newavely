import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

function mountFloatingHelp() {
  const media = Object.assign(new EventTarget(), { matches: true });
  const window = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => media });
  const root = { scrollHeight: 1500, clientHeight: 800 };
  const attrs = new Set();
  const dock = Object.assign(new EventTarget(), {
    offsetHeight: 52,
    setAttribute: name => attrs.add(name),
    removeAttribute: name => attrs.delete(name),
    matches: selector => {
      assert.ok(!selector.includes(":has("), "Chrome 91 rejects :has()");
      return false;
    },
    querySelector: () => null,
  });
  let effect;
  const { useScrollVisibility: installScrollVisibility } = appModuleLoader({
    globals: { window, document: { documentElement: root } },
    mocks: { react: { useEffect: fn => { effect = fn; } } },
  })("src/components/use-scroll-visibility.ts");
  installScrollVisibility({ current: dock }, "/space", "(max-width: 760px)");
  return {
    dock, media, dispose: effect(),
    dismissKeyboard() {
      window.dispatchEvent(new Event("newavely:keyboard-closed"));
      return attrs.has("data-scroll-hidden");
    },
    scroll(y) {
      window.scrollY = y;
      window.dispatchEvent(new Event("scroll"));
      return attrs.has("data-scroll-hidden");
    },
  };
}

test("floating help ignores small reversals and elastic overscroll, and reveals on upward travel", () => {
  const { scroll, dispose } = mountFloatingHelp();
  assert.equal(scroll(-100), false);
  assert.equal(scroll(20), false);
  assert.equal(scroll(34), true);
  assert.equal(scroll(800), true);
  assert.equal(scroll(700), true);
  assert.equal(scroll(694), true);
  assert.equal(scroll(685), false);
  assert.equal(scroll(0), false);
  dispose();
});

test("floating help returns for keyboard focus and stops tracking outside its mobile layout", () => {
  const { dock, media, scroll, dispose } = mountFloatingHelp();
  assert.equal(scroll(75), true);
  dock.dispatchEvent(new Event("focusin"));
  assert.equal(scroll(75), false);
  dock.offsetHeight = 0;
  assert.equal(scroll(130), false);
  dock.offsetHeight = 52;
  assert.equal(scroll(180), true);
  media.matches = false;
  media.dispatchEvent(new Event("change"));
  assert.equal(scroll(260), false);
  media.matches = true;
  media.dispatchEvent(new Event("change"));
  assert.equal(scroll(270), false);
  dispose();
  assert.equal(scroll(500), false);
});

test("keyboard focus inside floating help keeps it visible on browsers without :has()", () => {
  const { dock, scroll, dispose } = mountFloatingHelp();
  dock.querySelector = selector => selector === ":focus-visible" ? {} : null;
  assert.equal(scroll(50), false);
  dock.querySelector = () => null;
  assert.equal(scroll(90), true);
  dispose();
});

test("keyboard dismissal restores floating help and restarts scroll tracking at the current position", () => {
  const { scroll, dismissKeyboard, dispose } = mountFloatingHelp();
  assert.equal(scroll(75), true);
  assert.equal(dismissKeyboard(), false);
  assert.equal(scroll(80), false);
  assert.equal(scroll(115), true);
  dispose();
  assert.equal(dismissKeyboard(), true);
});


test("ordinary mobile destinations keep the primary dock visible, with editor and keyboard exclusions", () => {
  const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
  const nav = read("../src/components/member-space/navigation.tsx");
  const css = read("../src/app/mobile-first.css");
  const memberCss = read("../src/app/member-space.css");
  assert.doesNotMatch(nav, /useScrollVisibility|data-scroll-hidden/);
  assert.doesNotMatch(css, /\.mx-bottom\[data-scroll-hidden\]/);
  assert.match(nav, /aria-current=/);
  assert.match(nav, /prefetch=\{false\}/);
  assert.match(memberCss, /\.mx-bottom \[aria-current\] \{[^}]*box-shadow: inset 0 3px/);
  assert.match(memberCss, /\[data-editor-active="true"\],\s*select:focus,\s*dialog\[open\],\s*\[aria-modal="true"\][\s\S]*?\.mx-bottom \{\s*display: none;/);
  assert.match(css, /:root\[data-keyboard\] :is\(\.mx-bottom,[^}]*display: none/);
  assert.match(css, /--mobile-dock-reserve: calc\(var\(--mobile-dock-height\) \+ env\(safe-area-inset-bottom\)\)/);
});
