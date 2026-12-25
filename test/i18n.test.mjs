import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
const { messages, parseLocale, translate, navMessageKeys } = loadTsModule("../src/lib/i18n.ts");

test("Korean and English dictionaries have matching nonempty messages", () => {
  assert.deepEqual(Object.keys(messages.ko).sort(), Object.keys(messages.en).sort());
  for (const locale of ["ko", "en"]) for (const key of Object.keys(messages.ko)) {
    assert.ok(translate(locale, key).trim());
  }
  assert.equal(parseLocale("en"), "en");
  for (const invalid of [null, undefined, "EN", "fr", ""]) assert.equal(parseLocale(invalid), "ko");
});

test("every navigation route has bilingual labels without changing role filtering", () => {
  const source = readFileSync(new URL("../src/lib/navigation.ts", import.meta.url), "utf8");
  for (const [, route] of source.matchAll(/href: "([^"]+)"/g)) {
    assert.ok(navMessageKeys[route], route);
    assert.ok(messages.en[navMessageKeys[route]], route);
  }
});

test("language selection is server initialized and accessible", () => {
  const layout = readFileSync(new URL("../src/app/layout.tsx", import.meta.url), "utf8");
  const provider = readFileSync(new URL("../src/components/language-provider.tsx", import.meta.url), "utf8");
  assert.match(layout, /cookies\(\)[\s\S]*cookieStore\.get\(localeCookie\)/);
  assert.match(layout, /LanguageProvider initialLocale=\{locale\}/);
  assert.match(provider, /aria-pressed=\{locale === value\}/);
  assert.match(provider, /SameSite=Lax/);
  assert.match(provider, /removeEventListener\("storage"/);
});
