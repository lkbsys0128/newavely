import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("icon actions expose names and native dismissible options", () => {
  const source = read("../src/components/action-tools.tsx");
  assert.match(source, /aria-label=\{label\} title=\{label\}/);
  assert.match(source, /popoverTarget=\{id\}/);
  assert.match(source, /popover="auto"/);
  assert.match(source, /hidePopover\(\)/);
  const css = read("../src/app/editorial.css");
  assert.match(css, /width: 44px; height: 44px; min-width: 44px/);
  assert.match(css, /max-width: calc\(100vw - 32px\)/);
});

test("creation variants remain grouped and permission gated", () => {
  const bulletin = read("../src/components/bulletin-page.tsx");
  assert.match(bulletin, /canEdit && <div className="bulletin-actions">\s*<ActionOptions/);
  for (const key of ["createWebBulletin", "copyBulletin", "uploadBulletin", "editContent", "replaceImage"]) assert.ok(bulletin.includes(`t("${key}")`));
  const prayer = read("../src/components/prayer-meeting-page.tsx");
  assert.match(prayer, /canEdit && !editorActive/);
  assert.match(prayer, /editorActive = editing \|\| creating \|\| regenerating/);
  assert.match(prayer, /generationEnabled \? <Link href="\/prayer\?new=1&mode=ai"/);
  assert.match(prayer, /href="\/prayer\?new=1&mode=manual"/);
  assert.match(read("../src/app/prayer/page.tsx"), /initialCreationMode=\{params.mode === "manual"/);
});
