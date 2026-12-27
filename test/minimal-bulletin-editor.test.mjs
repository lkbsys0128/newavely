import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("minimal bulletin editor keeps labeled controls and selected section semantics", () => {
  const source = read("../src/components/web-bulletin-editor.tsx");
  assert.match(source, /aria-label=\{t\(preview \? "edit" : "bulletinEditorPreview"\)\}/);
  assert.match(source, /<EditorSectionNav label=\{t\("bulletinEditorSections"\)\}/);
  assert.match(source, /aria-pressed=\{!editingEnglish\}/);
  assert.match(source, /confirm\(t\("bulletinEditorPublishConfirm"\)\)/);
  assert.match(source, /onClick=\{\(\) => save\(false\)\}/);
});

test("editor-only styling reduces decoration without changing public bulletin theme", () => {
  const css = read("../src/components/bulletin-editor.module.css");
  const page = read("../src/components/bulletin-page.tsx");
  assert.match(css, /:has\(\.editor\).*christmas-scene/);
  assert.match(read("../src/app/editor-design.css"), /overflow-x: auto/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(page, /hasManagement && !webEdit && !editing/);
  assert.match(page, /\(canEdit \|\| publishable\) && history.length > 0/);
});
