import test from "node:test";
import assert from "node:assert/strict";
import { makeSyntheticFixture, scenarios } from "../scripts/audit/synthetic-fixtures.mjs";

test("audit fixtures are deterministic and have exact bounded record counts", () => {
  for (const [members, records] of scenarios) {
    const data = makeSyntheticFixture(members, records);
    assert.equal(data.members.length, members);
    assert.equal(data.members.reduce((sum, member) => sum + member.attendanceHistory.length, 0), records);
    assert.equal(new Set(data.members.map(m => m.role)).size, 7);
    for (const member of data.members) {
      assert.equal(member.email, "");
      assert.equal(new Set(member.attendanceHistory.map(r => r.eventId)).size, member.attendanceHistory.length);
    }
  }
  assert.deepEqual(makeSyntheticFixture(150, 5000), makeSyntheticFixture(150, 5000));
});
