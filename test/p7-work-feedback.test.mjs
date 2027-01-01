import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const { restoreRemovedRow } = loadTsModule("../src/lib/editor-undo.ts");

test("undo restores only the last removed row without losing later edits", () => {
  const remaining = [{key:"a",detail:"edited"}, {key:"c",detail:"new"}];
  const removed = {row:{key:"b",detail:"removed"}, index:1};
  assert.deepEqual(Array.from(restoreRemovedRow(remaining, removed)), [remaining[0], removed.row, remaining[1]]);
  assert.deepEqual(Array.from(restoreRemovedRow([], removed)), [removed.row]);
  assert.equal(restoreRemovedRow([removed.row], removed)[0], removed.row);
  const full = Array.from({length:100}, (_, i) => ({key:String(i)}));
  assert.equal(restoreRemovedRow(full, removed), full);
});
test("save feedback distinguishes pending and errors without automatically retrying", () => {
  const feedback = read("src/components/editor-feedback.tsx");
  assert.match(feedback, /role="status"/);
  assert.match(feedback, /role="alert"/);
  for (const path of ["web-bulletin-editor", "prayer-meeting-page", "sermon-manager"]) {
    const source = read("src/components/" + path + ".tsx");
    assert.match(source, /<EditorFeedback/);
    assert.match(source, /uiSaveUnconfirmed/);
  }
});
test("read retry is limited to temporary failures and stage is visible outside the modal", () => {
  assert.match(read("src/components/error-panel.tsx"), /code === "unavailable" \|\| code === "timeout"/);
  assert.match(read("src/components/ai-generation-progress.tsx"), /className=\{styles.inlineStage\} role="status"/);
});
