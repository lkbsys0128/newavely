import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";
const { personalAttendanceDays } = loadTsModule("../src/lib/personal-attendance.ts");
const { parseMemberAvatar } = loadTsModule("../src/lib/member-avatar.ts");
const { scopeMembersForRole } = loadTsModule("../src/lib/member-visibility.ts");
const { mergeProfileDirectory } = loadTsModule("../src/lib/member-profile-directory.ts");
const read = (path) => readFileSync(new URL(path,import.meta.url),"utf8");

test("personal timeline deduplicates dates and distinguishes absence from missing records", () => {
  const events = [{id:"a",title:"주일 예배",eventDate:"2026-12-06"},{id:"b",title:"주일 예배",eventDate:"2026-12-06"},{id:"c",title:"순모임",eventDate:"2026-12-06"},{id:"d",title:"주일 예배",eventDate:"2026-11-29"}];
  const member = {attendanceHistory: [{eventId:"a",eventDate:"2026-12-06",title:"주일 예배",status:"absent"},{eventId:"b",eventDate:"2026-12-06",title:"주일 예배",status:"present"},{eventId:"d",eventDate:"2026-11-29",title:"주일 예배",status:"absent"}]};
  const days = personalAttendanceDays(member,events,"2026-11-01","2026-12-12");
  assert.equal(days.length,3);
  assert.equal(days.find(d=>d.title==="주일 예배"&&d.date==="2026-12-06").status,"present");
  assert.equal(days.find(d=>d.title==="순모임").status,"unknown");
  assert.equal(days.find(d=>d.date==="2026-11-29").status,"absent");
  assert.equal(personalAttendanceDays({...member,attendanceHistoryHidden:true},events,"","2026-12-12").length,0);
  assert.equal(personalAttendanceDays(member,[],"2026-12-06","2026-12-06").length,1);
});
test("avatars accept only known presets and never uploaded photos", () => {
  for (const value of [null,{kind:"photo",path:"https://example.com/x.jpg"},{kind:"photo",path:"../../a.jpg"},{kind:"preset",preset:"<script>"}]) assert.equal(parseMemberAvatar(value).preset,"default");
  assert.equal(parseMemberAvatar({kind:"preset",preset:"cross"}).preset,"cross");
});
test("registered directory exposes only avatar metadata, never private profile fields", () => {
  const target={id:"target",authUserId:"auth",email:"email@example.com",status:"active",groupId:"g",groupName:"A",phone:"private",notes:"private",customFields:{profile_avatar:{kind:"preset",preset:"cross",secret:"private"},birthdate:"private"},attendanceHistory:[{note:"private"}]};
  const [visible]=scopeMembersForRole({role:"member",currentMemberId:"viewer",groups:[],members:[target]});
  assert.equal(visible.customFields.profile_avatar.preset,"cross");
  assert.equal(visible.customFields.profile_avatar.secret,undefined);
  assert.equal(visible.customFields.birthdate,undefined);
  assert.equal(visible.email,""); assert.equal(visible.notes,""); assert.equal(visible.attendanceHistory.length,0);
  const [inactive]=scopeMembersForRole({role:"member",currentMemberId:"viewer",groups:[],members:[{...target,status:"inactive"}]});
  assert.equal(inactive.customFields.profile_avatar,undefined);
});
test("profile UI preserves actions and the new labels exist in both languages", () => {
  const dashboard=read("../src/components/dashboard.tsx");
  assert.match(dashboard,/ActionOptions label=\{t\("memberSettings"\)\}/);
  assert.match(dashboard,/roster-inactive-filter/);
  assert.match(dashboard,/form action=\{syncAction\}.*IconAction/);
  assert.match(read("../src/app/profile/page.tsx"),/backHref=\{null\}/);
  assert.match(read("../src/components/member-detail.tsx"),/PersonalAttendance member=\{member\}/);
  const {profileKo,profileEn}=loadTsModule("../src/lib/profile-messages.ts");
  assert.deepEqual(Object.keys(profileKo).sort(),Object.keys(profileEn).sort());
  const migration=read("../db/069_member_avatars.sql");
  assert.ok(read("../db/schema.sql").includes(migration.trim()));
});

test("directory fills RLS-hidden members without changing private records or statistics loaders", () => {
  const self = {id:"self",notes:"private self note",customFields:{profile_avatar:{kind:"preset",preset:"cross"}}};
  const rows = [{id:"self",name:"Self"},{id:"other",name:"Other",group_id:"group",group_name:"Group",profile_avatar:{kind:"preset",preset:"bible",secret:"hidden"},email:"hidden"}];
  const result = mergeProfileDirectory([self],rows);
  assert.equal(result.length,2);
  assert.equal(result[0],self);
  assert.equal(result[1].displayName,"Other");
  assert.equal(result[1].groupName,"Group");
  assert.equal(result[1].customFields.profile_avatar.preset,"bible");
  assert.equal(result[1].customFields.profile_avatar.secret,undefined);
  assert.equal(result[1].email,"");
  assert.equal(result[1].notes,"");
  assert.equal(result[1].attendanceHistoryHidden,true);
  assert.equal(result[1].attendanceHistory.length,0);
  assert.match(read("../src/lib/app-page-data.ts"),/\["members", "groups"\]\.includes\(page\)/);
});
