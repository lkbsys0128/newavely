import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("public bulletin reader does not import the editor or editor-only dependencies", () => {
  const reader = read("src/components/web-bulletin.tsx");
  assert.match(reader, /export function WebBulletinDocument/);
  assert.doesNotMatch(reader, /WebBulletinEditor|@dnd-kit|saveWebBulletin|uploadBulletinAsset|BulletinSermonSource|BulletinEnglishEditor|BulletinAnnouncementSync/);
  const page = read("src/components/bulletin-page.tsx");
  assert.match(page, /dynamic\([\s\S]*import\("\.\/web-bulletin-editor"\)/);
  assert.match(page, /canEdit && webEdit \? <WebBulletinEditor/);
  assert.match(page, /loading: BulletinEditorLoading/);
  assert.match(page, /role="status" lang=\{locale\}/);
});

test("deferred editor retains draft version, copy behavior and existing save path", () => {
  const editor = read("src/components/web-bulletin-editor.tsx");
  assert.match(editor, /cloneBulletinData\(bulletin\?\.draft_content \|\| bulletin\?\.content \|\| emptyBulletinContent\(\)\)/);
  assert.match(editor, /saveWebBulletin\(\{ title, date, content, version: copy \? 0 : bulletin\?\.version \?\? 0, publish \}\)/);
  assert.match(editor, /import \{ WebBulletinDocument \} from "\.\/web-bulletin"/);
  assert.match(editor, /if \(generating\) return/);
  assert.doesNotMatch(editor, /createServiceRoleClient/);
});

test("image selection updates file and preview together without an effect-driven render", () => {
  const page = read("src/components/bulletin-page.tsx");
  assert.match(page, /setImage\(\{ file: selected, preview: selected \? URL.createObjectURL\(selected\) : "" \}\)/);
  assert.match(page, /useEffect\(\(\) => \(\) => \{ if \(preview\) URL.revokeObjectURL\(preview\); \}, \[preview\]\)/);
  assert.doesNotMatch(page, /setPreview/);
});
