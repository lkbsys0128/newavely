import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";

const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
const toggle = readFileSync(new URL("../src/components/theme-toggle.tsx", import.meta.url), "utf8");
const bootstrap = layout.match(/const themeScript = `([\s\S]*?)`;/)[1];
const initial = ts.transpileModule(toggle.match(/function getInitialTheme\(\): Theme \{[\s\S]*?\n\}/)[0], {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;

test("first paint and toggle default to dark and preserve explicit saved preferences", () => {
  for (const saved of [null, "invalid", "light", "dark", "blocked"]) {
    const localStorage = { getItem() { if (saved === "blocked") throw new Error("blocked"); return saved; } };
    const document = { documentElement: { dataset: {}, style: {} } };
    vm.runInNewContext(bootstrap, { localStorage, document });
    const expected = saved === "light" ? "light" : "dark";
    assert.equal(document.documentElement.dataset.theme, expected);
    assert.equal(document.documentElement.style.colorScheme, expected);
    assert.equal(vm.runInNewContext(`${initial}; getInitialTheme()`, { window: { localStorage }, storageKey: "newavely-theme" }), expected);
  }
  assert.equal(vm.runInNewContext(`${initial}; getInitialTheme()`), "dark");
  assert.match(toggle, /useState<Theme>\("dark"\)/);
});
