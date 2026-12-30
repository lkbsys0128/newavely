import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { mergeAnnouncementTemplates } from "../src/lib/announcement-template-library.ts";

const row = (title, body = "Body", category = "Community") => ({ title, body, category, phase: "other", url: "" });
const saved = (id, row_data, archive_row = null) => ({ id, row_data, archive_row, revision: 1 });
const historical = (row, draft) => ({ row, draft, originalLink: "https://example.com/old", dates: ["2025-12-21", ""] });

test("one result list retains saved and historical templates, with distinct identities and original metadata", () => {
  const templates = [saved("1", row("Welcome"))];
  const archive = { candidates: [historical(2, row("Retreat")), historical(3, row("Welcome"))], omitted: 0 };
  const before = JSON.stringify({ templates, archive });
  const choices = mergeAnnouncementTemplates(templates, archive, "");
  assert.deepEqual(choices.map(({ key, source }) => [key, source]), [["saved:1", "saved"], ["archive:2", "archive"], ["archive:3", "archive"]]);
  assert.equal(choices[1].row.url, "");
  assert.equal(choices[1].original.originalLink, "https://example.com/old");
  assert.equal(JSON.stringify({ templates, archive }), before);
  assert.deepEqual(mergeAnnouncementTemplates(templates, undefined, "").map(({ key }) => key), ["saved:1"]);
});

test("the same search filters archive titles and categories without dropping saved RPC results", () => {
  const archive = { candidates: [historical(2, row("Retreat")), historical(3, row("Welcome", "Body", "Family"))], omitted: 0 };
  assert.deepEqual(mergeAnnouncementTemplates([], archive, " RETREAT ").map(({ key }) => key), ["archive:2"]);
  assert.deepEqual(mergeAnnouncementTemplates([], archive, "family").map(({ key }) => key), ["archive:3"]);
  assert.deepEqual(mergeAnnouncementTemplates([], archive, "unknown"), []);
});

test("deduplication is conservative when an archive row moves or is changed", () => {
  const templates = [saved("1", row("Welcome"), 2), saved("2", row("Other"), 3)];
  const archive = { candidates: [historical(2, row("Welcome")), historical(3, row("Welcome")), historical(4, row("Welcome")), historical(5, row("Other", "New details"))], omitted: 0 };
  assert.deepEqual(mergeAnnouncementTemplates(templates, archive, "").map(({ key }) => key), ["saved:1", "saved:2", "archive:3", "archive:4", "archive:5"]);
  assert.ok(mergeAnnouncementTemplates([saved("1", row("Welcome", "Changed"), 2)], archive, "").some(({ key }) => key === "archive:2"));
});

test("archive access and failure handling remain behind the existing permission RPC", () => {
  const action = readFileSync(new URL("../src/app/worship/announcements/actions.ts", import.meta.url), "utf8");
  assert.ok(action.includes('if (!includeArchive || !data.editor) return { data };'));
  assert.ok(action.indexOf('if (!includeArchive || !data.editor)') < action.indexOf('const archive = await readArchiveSource();'));
  assert.ok(action.includes('archiveError: true'));
  const editor = readFileSync(new URL("../src/app/worship/announcements/weekly-announcements-editor.tsx", import.meta.url), "utf8");
  assert.ok(editor.includes('if (selectedArchive && !archiveReviewed) return;'));
  assert.ok(editor.includes('searchAnnouncementTemplates)(query, !archive)'));
});
