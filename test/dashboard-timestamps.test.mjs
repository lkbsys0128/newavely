import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import vm from "node:vm";
import ts from "typescript";
import { createElement } from "react";
import { renderToString } from "react-dom/server";

const source = readFileSync(new URL("../src/components/dashboard.tsx", import.meta.url), "utf8");
const notes = readFileSync(new URL("../src/components/member-status-board.tsx", import.meta.url), "utf8");
const parsed = ts.createSourceFile("dashboard.tsx", source + "\n" + notes, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
const names = ["formatStatusUpdatedAt", "formatShortDateTime"];
// Run the actual component helpers without loading unrelated server actions.
const functions = parsed.statements.filter(node => ts.isFunctionDeclaration(node) && names.includes(node.name?.text));
assert.equal(functions.length, names.length);
const compiled = ts.transpileModule(functions.map(node => node.getText(parsed).replace(/^export /, "")).join("\n"), {
  compilerOptions: { target: ts.ScriptTarget.ES2022 },
}).outputText;
const formatters = vm.runInNewContext(`${compiled}\n({ ${names.join(", ")} })`, { statusFormatters: new Map() });

test("dashboard timestamps hydrate identically across server and browser timezones", () => {
  const original = process.env.TZ;
  const cases = [
    ["2026-06-29T06:30:00Z", "2026. 6. 28. 오후 11:30 GMT-7"],
    ["2026-12-13T07:30:00Z", "2026. 12. 12. 오후 11:30 GMT-8"],
    ["2026-03-08T09:30:00Z", "2026. 3. 8. 오전 1:30 GMT-8"],
    ["2026-03-08T10:30:00Z", "2026. 3. 8. 오전 3:30 GMT-7"],
    ["2026-11-01T08:30:00Z", "2026. 11. 1. 오전 1:30 GMT-7"],
    ["2026-11-01T09:30:00Z", "2026. 11. 1. 오전 1:30 GMT-8"],
  ];
  try {
    for (const [value, expected] of cases) {
      const html = [];
      for (const zone of ["UTC", "America/Los_Angeles", "Asia/Seoul", "Pacific/Honolulu"]) {
        process.env.TZ = zone;
        for (const name of names) {
          const text = formatters[name](value);
          assert.equal(text, expected, `${name}: ${zone}, ${value}`);
          html.push(renderToString(createElement("time", { dateTime: value }, text)));
        }
        const abbreviation = expected.endsWith("GMT-8") ? "PST" : "PDT";
        assert.equal(formatters.formatStatusUpdatedAt(value, "ko"), expected.replace(/GMT-[78]$/, abbreviation));
        const english = formatters.formatStatusUpdatedAt(value, "en");
        assert.ok(english.endsWith(` ${abbreviation}`));
        assert.doesNotMatch(english, /GMT|UTC/);
      }
      assert.equal(new Set(html).size, 1);
    }
  } finally {
    if (original === undefined) delete process.env.TZ;
    else process.env.TZ = original;
  }
});

test("invalid timestamp fallbacks and timestamp strings remain unchanged", () => {
  assert.equal(formatters.formatStatusUpdatedAt("invalid"), "방금");
  assert.equal(formatters.formatStatusUpdatedAt("invalid", "en"), "Just now");
  assert.equal(formatters.formatShortDateTime("invalid"), "invalid");
  assert.match(notes, /<time dateTime=\{message\.updatedAt\}>\{formatStatusUpdatedAt\(message\.updatedAt, locale\)\}<\/time>/);
});

test("mobile status cards keep the full timestamp visible below the content", () => {
  const css = readFileSync(new URL("../src/app/globals.css", import.meta.url), "utf8");
  assert.match(css, /\.member-status-card time\s*\{\s*display: block;\s*grid-column: 1 \/ -1;\s*white-space: normal;/);
  assert.doesNotMatch(css, /\.member-status-card time\s*\{\s*display: none;/);
});
