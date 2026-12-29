import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";

const { translate } = loadTsModule("../src/lib/i18n.ts");
const read = path => readFileSync(new URL(path, import.meta.url), "utf8");

test("editor notices have distinct Korean and English publication guidance", () => {
  for (const key of ["prayerEditorNotice", "bulletinEditorNotice", "bulletinImageEditorNotice", "sermonEditorNotice"]) {
    const ko = translate("ko", key), en = translate("en", key);
    assert.match(ko, /[가-힣]/);
    assert.match(en, /[A-Za-z]/);
    assert.notEqual(ko, en);
    assert.ok(ko.length < 200 && en.length < 250);
  }
  assert.match(translate("en", "bulletinEditorNotice"), /drafts remain private/);
  assert.match(translate("en", "sermonEditorNotice"), /do not automatically update/);
});

test("notices are inside editing surfaces and hidden in bulletin preview", () => {
  const prayer = read("../src/components/prayer-meeting-page.tsx");
  const prayerNotice = prayer.indexOf('t(replacement ? "prayerRegenerateDraftNotice" : "prayerEditorNotice")');
  assert.ok(prayerNotice > prayer.indexOf('<form className="management-form prayer-editor"'));
  assert.ok(prayerNotice < prayer.indexOf('<div className="prayer-editor-top">'));
  const bulletin = read("../src/components/web-bulletin-editor.tsx");
  assert.match(bulletin, /\{!preview \? <p className=\{editorStyles.notice\} lang=\{locale\}>\{t\("bulletinEditorDraftNotice"\)\}/);
  assert.match(translate("en", "bulletinEditorDraftNotice"), /private until published/);
  const sermon = read("../src/components/sermon-manager.tsx");
  assert.match(sermon, /<PageView view="sermon-editor">[\s\S]*?<p className="editor-notice"[^>]*>\{t\("sermonEditorNotice"\)\}/);
  const image = read("../src/components/bulletin-page.tsx");
  assert.ok(image.indexOf('t("bulletinImageEditorNotice")') > image.indexOf('{canEdit && editing ? <form'));
});
