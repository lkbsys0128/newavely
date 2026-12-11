import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";

const read = path => readFileSync(new URL(path, import.meta.url), "utf8");
const { translate } = loadTsModule("../src/lib/i18n.ts");

test("shared editor section controls preserve selection and native keyboard buttons", () => {
  const nav = read("../src/components/editor-section-nav.tsx");
  assert.match(nav, /<nav className="editor-section-nav" aria-label=\{label\}/);
  assert.match(nav, /type="button"/);
  assert.match(nav, /aria-pressed=\{value === section.id\}/);
  assert.match(nav, /disabled=\{disabled\}/);
  for (const file of ["web-bulletin-editor", "sermon-manager"]) {
    assert.match(read(`../src/components/${file}.tsx`), /<EditorSectionNav/);
  }
});

test("sermon sections keep inputs mounted and reveal invalid fields before focusing", () => {
  const sermon = read("../src/components/sermon-manager.tsx");
  for (const section of ["basics", "manuscript", "sharing"]) {
    assert.ok(sermon.includes(`hidden={section !== "${section}"} data-sermon-section="${section}"`));
  }
  assert.match(sermon, /onInvalidCapture=/);
  assert.match(sermon, /setSection\(targetSection\); requestAnimationFrame\(\(\) => field.focus\(\)\)/);
  assert.match(sermon, /disabled=\{pending\}/);
  assert.match(read("../src/components/sermon-workflow.module.css"), /\.section\[hidden\] \{ display: none; \}/);
});

test("shared editing styles cover each form family while preserving modal boundaries", () => {
  const css = read("../src/app/editor-design.css");
  for (const form of ["management-form", "member-form", "calendar-event-form", "new-family-side-form", "feedback-admin-form", "reason-form", "status-composer-form"]) assert.ok(css.includes(`.${form}`));
  assert.match(css, /not\(\[role="dialog"\]\)/);
  assert.match(css, /100dvh/);
  assert.match(css, /safe-area-inset-bottom/);
  assert.match(css, /min-height: 44px/);
  assert.match(css, /focus-visible/);
  assert.match(css, /body:has\(\[data-editor-active="true"\]/);
  assert.doesNotMatch(css, /\.attendance-toggle|\.danger-button\s*\{/);
});

test("new editor controls have Korean and English labels", () => {
  const close = read("../src/components/editor-close-button.tsx");
  assert.match(close, /aria-label=\{t\("close"\)\}/);
  assert.match(close, /title=\{t\("close"\)\}/);
  assert.match(close, /type="button"/);
  for (const key of ["editorPageSections", "editorSermonSections", "editorPrayerModes", "editorBasicInfo", "editorSavePublic", "editorAddRow", "editorCancel"]) {
    assert.match(translate("ko", key), /[가-힣]/);
    assert.match(translate("en", key), /[A-Za-z]/);
  }
});

test("mobile modal gutters and sticky headers match the editor padding", () => {
  const css = read("../src/app/editor-design.css");
  assert.match(css, /\.confirm-modal-backdrop :is\(\.new-family-management-modal, \.group-members-modal, \.attendance-reason-modal\) \{ width: 100%; min-width: 0; \}/);
  assert.match(css, /\.group-modal-heading \{ margin-inline: -16px; padding-inline: 16px; \}/);
  assert.match(css, /\.group-members-modal \{ padding-top: 0; \}/);
});
