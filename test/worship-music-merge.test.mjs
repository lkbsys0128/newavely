import assert from "node:assert/strict";
import test from "node:test";
import { loadTsModule } from "./load-ts-module.mjs";

const { compareSetlists } = loadTsModule("../src/lib/worship-music-merge.ts");
const a = { title: "A", key: "G", flow: "Intro", scoreUrl: "", referenceUrl: "" };
const b = { ...a, title: "B" };
const base = { songs: [a, b], memo: "" };
const defaults = review => Array.from(review.differences, d => d.preferred);
const json = value => JSON.parse(JSON.stringify(value));

test("segue merges with a key edit but competes with a reordered setlist", () => {
  const mine = { songs: [{ ...a, segue: true }, b], memo: "" };
  const latest = { songs: [{ ...a, key: "E" }, b], memo: "" };
  const review = compareSetlists(base, mine, latest);
  assert.deepEqual(json(review.resolve(defaults(review)).songs[0]), { ...a, segue: true, key: "E" });
  const moved = compareSetlists(base, mine, { songs: [b, a], memo: "" });
  assert.equal(moved.resolve(defaults(moved)), null);
  assert.deepEqual(json(moved.resolve(["latest"]).songs), [b,a]);
  assert.deepEqual(json(moved.resolve(["mine"]).songs), mine.songs);
});

test("merge independent edits by exact title, even with a reordered response copy", () => {
  const response = { ...a, title: "설교 후 찬양: A" };
  const mine = { songs: [b, { ...a, key: "D" }, response], memo: "" };
  const latest = { songs: [{ ...a, scoreUrl: "https://example.org" }, { ...b, key: "C" }], memo: "new" };
  const review = compareSetlists(base, mine, latest);
  assert.deepEqual(json(review.resolve(defaults(review))), {
    songs: [latest.songs[1], { ...latest.songs[0], key: "D" }, response], memo: "new",
  });
  assert.equal(latest.songs[0].key, "G");
  assert.equal(a.key, "G");
});

test("overlapping changes require decisions; lyrics travel with their arrangement", () => {
  const mine = { songs: [{ ...a, flow: "Bridge" }, b], memo: "mine" };
  const latest = { songs: [{ ...a, partLyrics: [{ label: "Intro", text: "Synthetic" }] }, b], memo: "theirs" };
  const review = compareSetlists(base, mine, latest);
  assert.deepEqual(defaults(review), [undefined, undefined]);
  assert.equal(review.resolve(["mine"]), null);
  assert.deepEqual(json(review.resolve(["latest", "mine"])), { songs: latest.songs, memo: mine.memo });
  assert.deepEqual(json(review.resolve(["mine", "latest"])), { songs: mine.songs, memo: latest.memo });
  const third = { ...latest, memo: "third save" };
  const retry = compareSetlists(latest, review.resolve(["latest", "mine"]), third);
  assert.equal(retry.resolve(defaults(retry)), null);
});

test("deletion versus an edit, competing additions and duplicate titles do not silently drop songs", () => {
  for (const [start, mine, latest] of [
    [base.songs, [b], [{ ...a, key: "F" }, b]],
    [base.songs, [a, b, { ...a, title: "C" }], [a, b, { ...a, title: "D" }]],
    [[a, a], [a, { ...a, key: "D" }], [{ ...a, key: "E" }, a]],
  ]) {
    const review = compareSetlists({ songs: start }, { songs: mine }, { songs: latest });
    assert.deepEqual(defaults(review), [undefined]);
    assert.deepEqual(json(review.resolve(["mine"]).songs), mine);
    assert.deepEqual(json(review.resolve(["latest"]).songs), latest);
  }
  assert.deepEqual(defaults(compareSetlists(base, base, base)), []);
});
