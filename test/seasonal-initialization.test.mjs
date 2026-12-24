import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";

const theme = loadTsModule("../src/lib/seasonal-theme.ts");
const settings = loadTsModule("../src/lib/seasonal-setting.ts");
function load(file, mocks, globals = {}) {
  const loaded = { exports: {} };
  const source = ts.transpileModule(readFileSync(new URL(file, import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX },
    fileName: file,
  }).outputText;
  vm.runInNewContext(source, { module: loaded, exports: loaded.exports, process, Date, Intl, ...globals,
    require(name) {
      if (name === "react/jsx-runtime") return { jsx: (type, props) => ({ type, props }), jsxs: (type, props) => ({ type, props }) };
      assert.ok(Object.hasOwn(mocks, name), `Unexpected import ${name}`);
      return mocks[name];
    },
  });
  return loaded.exports;
}

test("personal preference readiness follows storage read, including unavailable storage", () => {
  for (const saved of ["on", "off", null, "invalid", "blocked"]) {
    const states = [], effects = []; let cursor = 0;
    const listeners = new Map();
    const react = {
      createContext: value => ({ Provider: "provider", value }), useContext: context => context.value,
      useState(initial) { const index = cursor++; if (!(index in states)) states[index] = initial;
        return [states[index], value => { states[index] = typeof value === "function" ? value(states[index]) : value; }]; },
      useEffect(effect) { effects.push(effect); },
    };
    const { SeasonalSettingProvider } = load("../src/components/seasonal-setting-provider.tsx", {
      react, "@/lib/seasonal-setting": settings, "@/lib/seasonal-theme": theme, "@/lib/visible-read": {},
    }, { window: { localStorage: { getItem() { if (saved === "blocked") throw new Error("blocked"); return saved; } },
      addEventListener: (name, callback) => listeners.set(name, callback), removeEventListener: name => listeners.delete(name) } });
    const initial = { preference: "on", version: 1, ready: true };
    const render = () => { cursor = 0; return SeasonalSettingProvider({ initial, children: null }).props.value; };
    assert.equal(render().personalReady, false);
    const cleanup = effects[0]();
    const value = render();
    assert.equal(value.personalReady, true);
    assert.equal(value.preference, saved === "off" ? "off" : "on");
    assert.ok(listeners.has("storage"));
    cleanup();
    assert.equal(listeners.size, 0);
  }
});

test("scene does not override first-paint choice or start timers before browser preference is ready", () => {
  const effects = [];
  const { SeasonalTheme } = load("../src/components/seasonal-theme.tsx", {
    react: { useState: initial => [initial, () => {}], useEffect: effect => effects.push(effect) },
    "next/navigation": { usePathname: () => "/" }, "lucide-react": {},
    "@/components/language-provider": {}, "@/app/seasonal-actions": {},
    "@/lib/seasonal-theme": theme,
    "@/components/seasonal-setting-provider": { useSeasonalSetting: () => ({ preference: "on", personalReady: false }) },
  });
  assert.equal(SeasonalTheme({ signedIn: false }), null);
  // No window/document mocks: touching them before readiness makes this fail.
  assert.equal(effects[0](), undefined);
});
