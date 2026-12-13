import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";

const { getReadAttendanceIds } = loadTsModule("../src/lib/attendance-read-state.ts");
const events = [
  { id: "w1", eventDate: "2026-12-06" },
  { id: "g1", eventDate: "2026-12-06" },
  { id: "w2", eventDate: "2026-12-13" },
];
const read = (raw, selected = null) => [...getReadAttendanceIds(raw, events, selected)];

test("first visit and malformed storage consider existing events read", () => {
  for (const raw of [null, "broken", "null", "{}", "42"]) {
    assert.deepEqual(read(raw), ["w1", "g1", "w2"]);
  }
});

test("a valid empty record leaves new events unread", () => {
  assert.deepEqual(read("[]"), []);
  assert.deepEqual(read('["w1"]'), ["w1"]);
});

test("explicit selection marks both events on its date, not other dates", () => {
  assert.deepEqual(read("[]", "g1"), ["w1", "g1"]);
  assert.deepEqual(read('["w2"]', "w1"), ["w2", "w1", "g1"]);
});

test("unknown explicit selections remain read without marking other events", () => {
  assert.deepEqual(read("[]", "removed"), ["removed"]);
});

test("stored entries are deduplicated and non-string values ignored", () => {
  assert.deepEqual(read('["w1","w1",1,null,{},"g1"]'), ["w1", "g1"]);
});

test("merging is idempotent and preserves other tabs' read IDs", () => {
  const first = read('["other-tab"]', "g1");
  assert.deepEqual(read(JSON.stringify(first), "g1"), first);
  assert.deepEqual(first, ["other-tab", "w1", "g1"]);
  assert.deepEqual(events.map(event => event.id), ["w1", "g1", "w2"]);
});
