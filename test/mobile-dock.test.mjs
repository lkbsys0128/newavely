import assert from "node:assert/strict";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

function mountDock() {
  const media = Object.assign(new EventTarget(), { matches: true });
  const window = Object.assign(new EventTarget(), { scrollY: 0, matchMedia: () => media });
  const root = { scrollHeight: 1500, clientHeight: 800 };
  const attrs = new Set();
  const dock = Object.assign(new EventTarget(), {
    offsetHeight: 52,
    setAttribute: name => attrs.add(name),
    removeAttribute: name => attrs.delete(name),
    matches: () => false,
  });
  let effect;
  const { BottomNav } = appModuleLoader({
    globals: { window, document: { documentElement: root } },
    mocks: {
      react: { useEffect: fn => { effect = fn; }, useRef: () => ({ current: dock }) },
      "react/jsx-runtime": { jsx: () => null, jsxs: () => null },
      "next/navigation": { usePathname: () => "/space" },
      "@/components/seasonal-greeting": {}, "@/components/page-help-button": {},
      "../language-provider": { useLanguage: () => ({ t: key => key }) },
      "next/link": {}, "lucide-react": {}, "./common": {}, "../wave-line": {},
    },
  })("src/components/member-space/navigation.tsx");
  BottomNav();
  return {
    dock, media, dispose: effect(),
    scroll(y) {
      window.scrollY = y;
      window.dispatchEvent(new Event("scroll"));
      return attrs.has("data-scroll-hidden");
    },
  };
}

test("dock ignores small reversals and elastic overscroll, and reveals on upward travel", () => {
  const { scroll, dispose } = mountDock();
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

test("dock returns for keyboard focus and stops tracking outside its mobile layout", () => {
  const { dock, media, scroll, dispose } = mountDock();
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
