import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { loadTsModule } from "./load-ts-module.mjs";

const { seasonalBootstrapScript } = loadTsModule("../src/lib/seasonal-theme.ts");

const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const toggle = readFileSync(new URL("../src/components/theme-toggle.tsx", import.meta.url), "utf8");
const bootstrap = layout.match(/const themeScript = `([\s\S]*?)`;/)[1];
const initial = ts.transpileModule(toggle.match(/function getInitialTheme\(\): Theme \{[\s\S]*?\n\}/)[0], {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

test("first paint and toggle respect saved themes before, during and after New Year's Day", () => {
  assert.ok(layout.indexOf("__html: seasonalBootstrapScript") < layout.indexOf("__html: themeScript"));
  for (const [instant, fallback] of [
    ["2027-01-01T07:59:59Z", "dark"],
    ["2027-01-01T08:00:00Z", "light"],
    ["2027-01-02T07:59:59Z", "light"],
    ["2027-01-02T08:00:00Z", "dark"],
    ["2028-01-01T12:00:00Z", "dark"],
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
      const expected = saved === "light" || saved === "dark" ? saved : fallback;
      assert.equal(document.documentElement.dataset.theme, expected);
      assert.equal(document.documentElement.style.colorScheme, expected);
      assert.equal(vm.runInNewContext(`${initial}; getInitialTheme()`, { document, window: { localStorage }, storageKey: "newavely-theme" }), expected);
    }
  }
  assert.equal(vm.runInNewContext(`${initial}; getInitialTheme()`), "dark");
  assert.match(toggle, /useState<Theme>\("dark"\)/);
});
