import assert from "node:assert/strict";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";
import { input, verifiedResult } from "./helpers/prayer-generation-fixture.mjs";

const load = createPrayerModuleLoader();
const { restoreScoreSource } = load("src/lib/prayer-score-source.ts");
const { writablePrayerEntrySchema } = load("src/lib/prayer-meetings.ts");
const { archivedSongs } = load("src/lib/prayer-song-archive.ts");
const { toPrayerEditEntry } = load("src/lib/prayer-editor.ts");
const { prepareGeneratedPrayer } = load("src/lib/prayer-generation.ts");

for (const [detail, track, asset, extension, expected] of [
  ["정직한 예배", "32985502", "btsKVRKQrno", "png", "https://ujch.org/Board/Detail/76/157110"],
  ["더 원합니다", "4281843", "btrd7UfJXOZ", "jpg", "https://wonjufellowshipchurch.org/default/img/files/07-07-2024_WFC.pdf#page=5"],
]) {
  test("replace only the reviewed expired score for " + detail + " on read, edit and reuse", () => {
    const sourceUrl = "https://music.bugs.co.kr/track/" + track;
    const image = "https://blog.kakaocdn.net/dna/mock/" + asset + "/mock/img." + extension + "?expires=123&signature=test";
    const entry = { title: "찬양", detail, sourceUrl, additionalSourceUrls: [image],
      sourceModes: { [image]: "image" }, sourceLabels: { [sourceUrl]: "가사", [image]: "악보" } };
    for (const fixed of [restoreScoreSource(entry), toPrayerEditEntry(entry, "row"),
      archivedSongs([{ event_date: "2026-12-31", entries: [entry] }])[0].entry]) {
      assert.equal(fixed.sourceUrl, sourceUrl);
      assert.equal(fixed.sourceLabels[sourceUrl], "가사");
      assert.equal(fixed.additionalSourceUrls[0], expected);
      assert.equal(fixed.sourceModes[expected], "external");
      assert.equal(JSON.stringify(fixed).includes("signature"), false);
      assert.equal(writablePrayerEntrySchema.safeParse(fixed).success, true);
      assert.equal(restoreScoreSource(fixed), fixed);
    }
    assert.equal(entry.additionalSourceUrls[0], image);
    const other = image.replace(asset, "different");
    for (const unknown of [{ ...entry, sourceUrl: sourceUrl + "1" }, { ...entry, detail: "다른 곡" },
      { ...entry, additionalSourceUrls: [other], sourceModes: { [other]: "image" } },
      { ...entry, additionalSourceUrls: [image, other] }, { ...entry, sourceModes: { [image]: "external" } }]) {
      assert.equal(restoreScoreSource(unknown), unknown);
    }
  });
}

test("temporary viewer assets cannot be saved manually or via generated extra pages", () => {
  const valid = (sourceUrl, mode) => writablePrayerEntrySchema.safeParse({ title: "찬양", sourceUrl,
    ...(mode && { sourceModes: { [sourceUrl]: mode } }) }).success;
  assert.ok(valid("https://example.org/file.jpg?width=720"));
  assert.ok(valid("https://example.org/article?token=abc", "external"));
  assert.ok(!valid("https://example.org/asset?X-Amz-Signature=abc", "image"));
  assert.ok(!valid("https://example.org/file.jpg?Expires=123", "external"));
  assert.ok(!valid("https://blog.kakaocdn.net/dn/fixture/img?expires=123"));
  const result = verifiedResult();
  result.songs[0].additionalScoreImageUrls = ["https://example.org/file?X-Goog-Expires=60"];
  assert.throws(() => prepareGeneratedPrayer(input, result), /만료되는 이미지/);
});
