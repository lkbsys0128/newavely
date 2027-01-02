import test from "node:test";
import assert from "node:assert/strict";
import { attendanceFixture, attendanceRenderer, roles } from "./helpers/attendance-render-fixture.mjs";

const render = attendanceRenderer(undefined, {onIndex:()=>assert.fail("Unused attendance index was rebuilt")});
for (const role of roles) test(`attendance renderer keeps role ${role} views without the unused history index`, () => {
  for (const global of [false,true]) for (const selected of [false,true]) {
    const props=attendanceFixture({role,global,selected});
    const html=render(props);
    assert.match(html,/attendance-checklist/);
    assert.match(html,role === "welcome" ? /atWelcomeDesk/ : /Synthetic viewer/);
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
  assert.match(html,/uiEmptyEvents/);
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
  assert.match(adminHtml, /id="attendance-event-date".*?<summary>atExtra.*?<\/summary>.*?atGroupFilter.*?aria-label="atMemberSearch"/s);
  assert.equal(adminHtml.match(/name="visitorCount"/g)?.length, 1);
  assert.match(adminHtml, /atFollowup/);

  const welcome = renderSelected(attendanceFixture({ role:"welcome" }));
  assert.match(welcome, /id="attendance-event-date".*?<h2>atGuestCount<\/h2>.*?name="note".*?<details[^>]* open="">.*?atLeaders/s);
  assert.doesNotMatch(welcome, /atGroupFilter|atMemberSearch/);
  assert.match(welcome, /name="visitorCount"/);
  assert.match(welcome, /name="newFamilyCount"/);
  assert.doesNotMatch(welcome, /atOpenOverview|atFollowup|href="#attendance-create"/);
  assert.match(adminHtml, /<a [^>]*href="#attendance-create"/);
  assert.match(adminHtml, /aria-label="atPreviousDate"/);
  assert.match(adminHtml, /aria-label="atNextDate" disabled/);
});

test("welcome opens the latest eligible service, never a future or invalid event", () => {
  const props=attendanceFixture({role:"welcome",selected:false});
  props.attendanceEvents=[
    {id:"next",title:"주일 예배",eventDate:"2999-01-03"},
    {id:"group",title:"순모임",eventDate:"2021-05-09"},
    {id:"old",title:"주일 예배",eventDate:"2021-04-25"},
    {id:"latest",title:"주일 예배",eventDate:"2021-05-02"},
  ];
  assert.match(render(props),/name="eventDate" value="2021-05-02"/);
  const stale=attendanceRenderer(undefined,{query:"eventId=deleted"})(props);
  assert.doesNotMatch(stale,/name="visitorCount"/);
  props.attendanceEvents=props.attendanceEvents.slice(0,2);
  assert.doesNotMatch(render(props),/name="visitorCount"/);
  const ordinary=attendanceFixture({role:"member"});
  assert.doesNotMatch(attendanceRenderer(undefined,{query:"focus=extras"})(ordinary),/name="visitorCount"|atInstantCheck/);
  const focused=attendanceRenderer(undefined,{query:"focus=extras&eventId=e0-0"});
  assert.match(focused(attendanceFixture({role:"admin"})),/atGuestCount.*?atInstantCheck.*?atMemberSearch/s);
  ordinary.user.individualAccess=["attendanceManage"];
  const countsOnly=focused(ordinary);
  assert.match(countsOnly,/atGuestCount/);
  assert.doesNotMatch(countsOnly,/atInstantCheck|atMemberSearch/);
});

test("session shortcuts combine same-day events and are scoped by role", () => {
  const admin = render(attendanceFixture({role:"admin",weeks:8}));
  assert.match(admin,/href="\/attendance\?focus=extras"/);
  const sessions = admin.match(/<h2>atSessions<\/h2>(.*?)<\/section>/s)?.[1] ?? "";
  assert.equal(sessions.match(/<time dateTime=/gi)?.length, 5);
  assert.match(sessions, /atWorship · atGroup/);
  assert.match(admin, /<time dateTime="[^"]+">[^<]+<\/time> – <time dateTime="[^"]+">[^<]+<\/time> · atThroughYesterday/i);
  const staff = render(attendanceFixture({role:"staff"}));
  assert.doesNotMatch(staff,/href="\/attendance\?focus=extras"/);
  assert.match(staff,/atSessions/);
  assert.doesNotMatch(render(attendanceFixture({role:"welcome"})),/atSessions/);
});
