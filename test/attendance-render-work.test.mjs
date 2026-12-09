import test from "node:test";
import assert from "node:assert/strict";
import { attendanceFixture, attendanceRenderer, roles } from "./helpers/attendance-render-fixture.mjs";

const render = attendanceRenderer(undefined, {onIndex:()=>assert.fail("Unused attendance index was rebuilt")});
for (const role of roles) test(`attendance renderer keeps role ${role} views without the unused history index`, () => {
  for (const global of [false,true]) for (const selected of [false,true]) {
    const props=attendanceFixture({role,global,selected});
    const html=render(props);
    assert.match(html,/attendance-checklist/);
    assert.match(html,/Synthetic viewer/);
    if(global && role !== "member") assert.match(html,/Global-only summary/);
    else assert.doesNotMatch(html,/Global-only summary/);
  }
});

test("empty attendance data still renders without an index or invented attendance", () => {
  const html=render(attendanceFixture({size:0,weeks:0,global:false,selected:false}));
  assert.match(html,/아직 출석 이벤트가 없습니다/);
  assert.doesNotMatch(html,/NaN|Infinity/);
});
