import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { seasonalBootstrapScript } = loadTsModule("../src/lib/seasonal-theme.ts");

const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const { themeBootstrapScript, themeKeys } = loadTsModule("../src/lib/theme-preference.ts");
const bootstrap = themeBootstrapScript();

test("light is the fallback and only Seattle January 1 overrides a previous dark choice", () => {
  assert.ok(layout.indexOf("__html: seasonalBootstrapScript") < layout.indexOf("__html: themeBootstrapScript()"));
  for (const [instant, holiday] of [
    ["2026-12-29T07:59:59Z", null],
    ["2026-12-29T08:00:00Z", null],
    ["2026-12-30T08:00:00Z", null],
    ["2026-12-31T07:59:59Z", null],
    ["2026-12-31T08:00:00Z", null],
    ["2027-01-01T07:59:59Z", null],
    ["2027-01-01T08:00:00Z", "light"],
    ["2027-01-02T07:59:59Z", "light"],
    ["2027-01-02T08:00:00Z", null],
    ["2028-01-01T12:00:00Z", null],
  ]) {
    for (const saved of [null, "invalid", "light", "dark", "blocked"]) {
      const localStorage = { getItem(key) {
        if (saved === "blocked") throw new Error("blocked");
        return key === "newavely-theme" ? saved : null;
      } };
      const document = { documentElement: { dataset: {}, style: {} } };
      vm.runInNewContext(seasonalBootstrapScript(), {
        document, localStorage, Date: class extends Date { constructor() { super(instant); } },
      });
      vm.runInNewContext(bootstrap, { localStorage, document });
      const expected = holiday ?? (saved === "dark" ? "dark" : "light");
      assert.equal(document.documentElement.dataset.theme, expected);
      assert.equal(document.documentElement.style.colorScheme, expected);
    }
  }
});

function mount(phase, localStorage, preview = "") {
  const root = { dataset: { holidayScheme: phase, seasonPreview: preview ? "true" : "false" }, style: {} };
  const listeners = new Map();
  const globals = {
    document: { documentElement: root }, localStorage,
    location: { pathname: "/", search: preview }, URLSearchParams,
    window: {
      addEventListener: (name, handler) => listeners.set(name, handler),
      removeEventListener: name => listeners.delete(name),
    },
    MutationObserver: class {
      constructor(callback) { this.sync = callback; }
      observe(target, options) {
        assert.equal(target, root);
        assert.equal(options.attributeFilter[0], "data-holiday-scheme");
        listeners.set("phase", this.sync);
      }
      disconnect() { listeners.delete("phase"); }
    },
  };
  vm.runInNewContext(bootstrap, globals);
  const firstPaint = root.dataset.theme;
  const choice = { current: undefined };
  let current, effect;
  const { useThemeSetting: renderHook } = appModuleLoader({
    mocks: {
      react: {
        useRef: () => choice,
        useState: initial => [current ?? initial, next => { current = next; }],
        useEffect: fn => { effect = fn; },
      },
      "@/components/language-provider": {},
    },
    globals,
  })("src/components/theme-toggle.tsx");
  renderHook();
  const cleanup = effect();
  assert.equal(current, firstPaint);
  function expect(theme) {
    assert.equal(root.dataset.theme, theme);
    assert.equal(root.style.colorScheme, theme);
    assert.equal(current, theme);
  }
  return {
    expect,
    toggle: () => renderHook().toggleTheme(),
    advance(next) { root.dataset.holidayScheme = next; listeners.get("phase")(); },
    close() { cleanup(); assert.equal(listeners.size, 0); },
  };
}

test("holiday switches survive reload and the next scene starts with its own default", () => {
  const values = new Map([[themeKeys.preference, "dark"]]);
  const storage = { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) };
  const eve = mount("none", storage);
  eve.expect("dark");
  eve.toggle();
  eve.expect("light");
  eve.close();
  const reopened = mount("none", storage);
  reopened.expect("light");
  reopened.toggle();
  reopened.expect("dark");
  reopened.advance("light");
  reopened.expect("light");
  assert.equal(values.get(themeKeys.preference), "dark");
  reopened.toggle();
  reopened.expect("dark");
  reopened.close();
  const dawn = mount("light", storage);
  dawn.expect("dark");
  dawn.toggle();
  dawn.expect("light");
  dawn.advance("none");
  dawn.expect("light");
  dawn.close();
  mount("none", storage).expect("light");
});

test("a forced preview never replaces the real preference, and storage errors allow manual changes", () => {
  const writes = [];
  const preview = mount("light", {
    getItem: key => key === themeKeys.preference ? "dark" : "light",
    setItem: (...args) => writes.push(args),
  }, "?newYear=dawn");
  preview.expect("light");
  preview.toggle();
  preview.expect("dark");
  preview.close();
  assert.deepEqual(writes, []);
  const blocked = () => { throw new Error("blocked"); };
  const page = mount("none", { getItem: blocked, setItem: blocked });
  page.expect("light");
  page.toggle();
  page.expect("dark");
  page.advance("light");
  page.expect("light");
  page.toggle();
  page.advance("none");
  page.expect("dark");
  page.close();
});
