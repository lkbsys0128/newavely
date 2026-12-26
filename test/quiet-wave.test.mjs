import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
import vm from "node:vm";
import ts from "typescript";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const { editionDateParts } = loadTsModule("../src/lib/weekly-edition.ts");

test("edition date is the published calendar date, including DST Sundays and year boundaries", () => {
  for (const date of ["2026-03-08", "2026-11-01", "2026-12-13", "2027-01-03"]) {
    for (const locale of ["ko", "en"]) {
      const parts = editionDateParts(date, locale);
      assert.equal(parts.day, date.slice(8));
      assert.equal(parts.year, date.slice(0, 4));
      assert.equal(parts.weekday, locale === "ko" ? "일요일" : "Sunday");
    }
  }
  for (const date of ["", "2026-02-30", "2026-13-01", "not-a-date", "2026-12-13T00:00:00Z"]) assert.equal(editionDateParts(date, "en"), null);
});

test("weekly home uses only the public bulletin snapshot and keeps missing data honest", () => {
  const source = read("../src/components/public-weekly-edition.tsx");
  assert.match(source, /import "server-only"/);
  assert.match(source, /supabase\.rpc\("get_public_bulletin"\)/);
  assert.doesNotMatch(source, /get_bulletin_history|\.from\(|import .*service-role|draft_content/);
  assert.match(source, /"empty"/);
  assert.match(source, /state: "unavailable"/);
  assert.match(source, /<WeeklyEditionLink date=\{bulletin\?\.date\} state=\{state\}/);
  assert.doesNotMatch(source, /new Date\(/);
  const entry = read("../src/components/weekly-edition.tsx");
  assert.match(entry, /href="\/bulletin"/);
  assert.match(entry, /aria-label=\{parts.label\}/);
  assert.match(entry, /dateTime=\{date\}/);
});

test("public edition projects only a valid published date and safely handles empty/error responses", async () => {
  const { projectHomeBulletin } = loadTsModule("../src/lib/community-home.ts");
  const code = ts.transpileModule(read("../src/components/public-weekly-edition.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  for (const [response, expected] of [
    [{ data: { event_date: "2026-12-13", published: true, draft_content: { private: true } }, error: null }, { date: "2026-12-13", state: "ready" }],
    [{ data: null, error: null }, { state: "empty" }],
    [{ data: { event_date: "2026-02-30", published: true }, error: null }, { state: "unavailable" }],
    [{ data: null, error: { message: "private diagnostic" } }, { state: "unavailable" }],
    [null, { state: "unavailable" }],
  ]) {
    const exports = {};
    const calls = [];
    const values = [];
    vm.runInNewContext(code, { exports, require: name => {
      if (name === "server-only") return {};
      if (name === "react/jsx-runtime") return { jsx: (_component, props) => props };
      if (name.endsWith("supabase/cached-public-read")) return {
        bulletinEditionTag: "edition-fixture",
        cachedPublicRead: (tag, load) => async () => {
          assert.equal(tag, "edition-fixture");
          const value = await load({ rpc: async (...args) => { calls.push(args); if (!response) throw new Error("offline"); return response; } });
          values.push(value);
          return value;
        },
      };
      if (name.endsWith("supabase/env")) return { hasSupabaseEnv: () => true };
      if (name.endsWith("lib/community-home")) return { projectHomeBulletin };
      if (name === "./weekly-edition") return { WeeklyEditionLink: () => null };
      throw new Error(name);
    }});
    const result = await exports.PublicWeeklyEdition();
    assert.deepEqual(JSON.parse(JSON.stringify(result)), expected);
    assert.deepEqual(calls, [["get_public_bulletin"]]);
    assert.deepEqual(values.map(value=>value?.date ?? null), expected.date ? [expected.date] : expected.state === "empty" ? [null] : []);
  }
});

test("Wave Line is lightweight, static, decorative and uses theme color", () => {
  const source = read("../src/components/wave-line.tsx");
  assert.match(source, /\[0, 1, 2, 3, 4, 5\]/);
  assert.match(source, /aria-hidden="true"/);
  assert.match(source, /stroke="currentColor"/);
  assert.doesNotMatch(source, /useEffect|requestAnimationFrame|<image|http/);
  assert.match(read("../src/components/auth-panel.tsx"), /<WaveLine/);
  assert.match(read("../src/components/web-bulletin.tsx"), /<EditionDate date=\{date\}/);
});

test("official design documents map signatures and tokens to the maintained implementation", () => {
  const guide = read("../DESIGN.md");
  for (const signature of ["Wave Line", "Weekly Edition", "Seasonal Pixel Landscape"]) assert.ok(guide.includes(signature));
  assert.match(read("../AGENTS.md"), /DESIGN\.md/);
  assert.match(read("../src/app/layout.tsx"), /import "\.\/quiet-wave.css"/);
  const css = read("../src/app/quiet-wave.css");
  assert.match(css, /--control-border/);
  assert.match(css, /prefers-reduced-motion/);
  assert.doesNotMatch(css, /@import|font-size:[^;]*vw/);
});
