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

test("the on-demand member tab requires check-in access, not event management or extra counts", () => {
  for (const role of roles) {
    const props = attendanceFixture({ role, selected: false });
    assert.equal(render(props).includes("<span>멤버별</span>"), !["welcome", "member"].includes(role), role);
    props.user.individualAccess = ["attendanceCheck"];
    assert.match(render(props), />멤버별</);
  }
  const eventsOnly = attendanceFixture({ role: "member" });
  eventsOnly.user.individualAccess = ["attendanceManage"];
  assert.doesNotMatch(render(eventsOnly), />멤버별</);
});

test("empty attendance data still renders without an index or invented attendance", () => {
  const html=render(attendanceFixture({size:0,weeks:0,global:false,selected:false}));
  assert.match(html,/아직 출석 이벤트가 없습니다/);
  assert.doesNotMatch(html,/NaN|Infinity/);
});

test("the selected-date member checklist and the welcome count form remain role scoped", () => {
  const renderSelected = attendanceRenderer(undefined, { query: "eventId=e0-0" });
  const admin = attendanceFixture({ role:"admin" });
  admin.members[0].attendanceHistory[0].note = "Visible attendance note";
  const adminHtml = renderSelected(admin);
  assert.match(adminHtml, /Synthetic 0 · atOpenOverview · atNote/);
  assert.match(adminHtml, /Synthetic 0 atWorship atPresent/);
  const reasonButton = adminHtml.match(/<button[^>]*aria-label="Synthetic 0 atGroup atExcused"[^>]*>/)?.[0];
  assert.match(reasonButton ?? "", /aria-haspopup="dialog"/);
  assert.doesNotMatch(reasonButton ?? "", /aria-pressed=/);
  assert.match(adminHtml, /type="search" aria-label="atMemberSearch"/);
  assert.match(adminHtml, /id="attendance-event-date".*?<summary>atExtra<\/summary>.*?atGroupFilter.*?aria-label="atMemberSearch"/s);
  assert.equal(adminHtml.match(/name="visitorCount"/g)?.length, 1);
  assert.match(adminHtml, /atFollowup/);

  const welcome = renderSelected(attendanceFixture({ role:"welcome" }));
  assert.match(welcome, /<h2>atExtra<\/h2>/);
  assert.match(welcome, /id="attendance-event-date".*?<h2>atExtra<\/h2>/s);
  assert.doesNotMatch(welcome, /atGroupFilter|atMemberSearch/);
  assert.match(welcome, /name="visitorCount"/);
  assert.match(welcome, /name="newFamilyCount"/);
  assert.doesNotMatch(welcome, /atOpenOverview|atFollowup|href="#attendance-create"/);
  assert.match(adminHtml, /<a [^>]*href="#attendance-create"/);
  assert.match(adminHtml, /aria-label="atPreviousDate"/);
  assert.match(adminHtml, /aria-label="atNextDate" disabled/);
});
