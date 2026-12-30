import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { seasonalBootstrapScript } = loadTsModule("../src/lib/seasonal-theme.ts");

const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const toggle = readFileSync(new URL("../src/components/theme-toggle.tsx", import.meta.url), "utf8");
const bootstrap = layout.match(/const themeScript = `([\s\S]*?)`;/)[1];
const initial = ts.transpileModule(toggle.match(/function getInitialTheme\([^)]*\): Theme \{[\s\S]*?\n\}/)[0], {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

test("first paint and toggle override saved modes only during the Seattle New Year period", () => {
  assert.ok(layout.indexOf("__html: seasonalBootstrapScript") < layout.indexOf("__html: themeScript"));
  for (const [instant, holiday] of [
    ["2026-12-29T07:59:59Z", null],
    ["2026-12-29T08:00:00Z", "dark"],
    ["2026-12-30T08:00:00Z", "dark"],
    ["2026-12-31T07:59:59Z", "dark"],
    ["2026-12-31T08:00:00Z", "dark"],
    ["2027-01-01T07:59:59Z", "dark"],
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
      const expected = holiday ?? (saved === "light" ? "light" : "dark");
      assert.equal(document.documentElement.dataset.theme, expected);
      assert.equal(document.documentElement.style.colorScheme, expected);
      assert.equal(vm.runInNewContext(`${initial}; getInitialTheme()`, { document, window: { localStorage }, storageKey: "newavely-theme" }), expected);
    }
  }
  assert.equal(vm.runInNewContext(`${initial}; getInitialTheme()`), "dark");
  assert.match(toggle, /useState<Theme>\("dark"\)/);
});

test("holiday toggles are temporary and the original preference returns on January 2", () => {
  const root = { dataset: { holidayScheme: "dark" }, style: {} };
  let saved = "light";
  const writes = [];
  const localStorage = {
    getItem: () => saved,
    setItem(key, value) { writes.push([key, value]); saved = value; },
  };
  let current, effect, sync;
  const { useThemeSetting } = appModuleLoader({
    mocks: {
      react: {
        useRef: () => ({ current: null }),
        useState: initial => [current ?? initial, next => { current = next; }],
        useEffect: fn => { effect = fn; },
      },
      "@/components/language-provider": {},
    },
    globals: {
      document: { documentElement: root }, window: { localStorage },
      MutationObserver: class {
        constructor(callback) { sync = callback; }
        observe(target, options) {
          assert.equal(target, root);
          assert.equal(options.attributeFilter[0], "data-holiday-scheme");
        }
        disconnect() {}
      },
    },
  })("src/components/theme-toggle.tsx");
  useThemeSetting();
  const cleanup = effect();
  assert.equal(current, "dark");
  useThemeSetting().toggleTheme();
  assert.equal(root.dataset.theme, "light");
  root.dataset.holidayScheme = "light";
  sync();
  useThemeSetting().toggleTheme();
  assert.equal(root.dataset.theme, "dark");
  assert.deepEqual(writes, []);
  root.dataset.holidayScheme = "none";
  sync();
  assert.equal(current, "light");
  assert.equal(root.style.colorScheme, "light");
  useThemeSetting().toggleTheme();
  assert.deepEqual(writes, [["newavely-theme", "dark"]]);
  cleanup();
});
