import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { buildGlobalAppStats } = appModuleLoader()("src/lib/app-page-data.ts");
const groups = [{ id: "g", name: "Group", leaderMemberId: "a" }];
const events = [{id:"w",title:"주일 예배",eventDate:"2026-11-29"},{id:"m",title:"순모임",eventDate:"2026-11-29"}];
const members = ["a","b","c"].map((id,i)=>({id,name:id,displayName:id,email:"",role:"member",status:"active",groupId:"g",customFields:{},careFollowups:[],
  attendanceHistory:events.map((event)=>({eventId:event.id,status:i===0?"present":i===1?"excused":"absent"})),present:i===0}));
const plain = (value) => JSON.parse(JSON.stringify(value));
test("admin alerts keep the latest 100 window and omit message bodies, notes and group details", async () => {
  const {getFeedbackAlerts} = appModuleLoader()("src/lib/supabase/data.ts");
  const query = {
    from(table){assert.equal(table,"admin_feedback_messages");return this;},
    select(fields){
      assert.equal(fields,"id,title,status,reporter:members!admin_feedback_messages_reporter_member_id_fkey(name,english_name:custom_fields->english_name)");
      return this;
    },
    order(field,options){assert.equal(field,"created_at");assert.equal(options.ascending,false);return this;},
    limit(count){
      assert.equal(count,100);
      return {data:[{id:"a",status:"open",title:"A",reporter:[{name:"가",english_name:"A"}],message:"private"},
        {id:"b",status:"resolved",title:"B",reporter:null}]};
    },
  };
  assert.deepEqual(plain(await getFeedbackAlerts(query)),[
    {id:"a",status:"open",title:"A",reporterName:"가 (A)"},
    {id:"b",status:"resolved",title:"B",reporterName:"알 수 없음"},
  ]);
});
test("support pages bypass the roster without bypassing approval, role checks or admin alerts", async () => {
  const calls = [];
  let role = "member", pending = false, delegated = false;
  const mark = name => async () => { calls.push(name); return []; };
  const {getAppPageData} = appModuleLoader({mocks:{
    "@/lib/supabase/env":{hasSupabaseEnv:()=>true},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{},user:{id:"auth"}})},
    "@/lib/supabase/individual-access":{renderAccess:async()=>delegated ? ["newFamily"] : []},
    "@/lib/supabase/data":{
      getOrCreateCurrentMember:async()=>({id:"a",role,needsOnboarding:pending}),
      getAdminFeedbackMessages:async(_, id, manager)=>{assert.equal(id,"a");calls.push(manager?"inbox":"mine");return [];},
      getFeedbackAlerts:mark("alerts"),
      getViewerDisplayName:async(_,id)=>{assert.equal(id,"a");return "Viewer";},
      getMemberLinkRequests:mark("links"),getGroupChoices:mark("choices"),
      getNewFamilyApplicants:mark("applicants"),getAuditLogs:mark("audit"),
    },
  }})("src/lib/app-page-data.ts");
  for (role of ["owner","admin","leader","staff","assistant","welcome","member"]) {
    const admin = role === "admin" || role === "owner";
    for (const page of ["audit","new-family","feedback"]) {
      calls.length = 0;
      const data = await getAppPageData({page});
      assert.equal(data.status,"ready");
      assert.ok(!("members" in data) && !("globalStats" in data));
      const expected = admin ? ["links",page === "feedback" ? "inbox" : "alerts"] : [];
      if (admin && page === "audit") expected.push("audit");
      if ((admin || role === "welcome") && page === "new-family") expected.push("choices","applicants");
      if (!admin && page === "feedback") expected.push("mine");
      assert.deepEqual(calls.sort(),expected.sort(),role+"/"+page);
    }
  }
  delegated = true;
  calls.length = 0;
  await getAppPageData({page:"new-family"});
  assert.deepEqual(calls.sort(),["applicants","choices"]);
  pending = true;
  calls.length = 0;
  assert.equal((await getAppPageData({page:"new-family"})).status,"onboarding");
  assert.deepEqual(calls,["links"]);
});
test("page-scoped statistics preserve required results and omit unrelated trends", () => {
  const all = buildGlobalAppStats(members,groups,events,"w");
  for (const page of ["dashboard","attendance","groups","calendar","permissions","profile","member-detail","members","audit","feedback","new-family","links"]) {
    const stats = buildGlobalAppStats(members,groups,events,"w",undefined,[],page);
    assert.deepEqual(plain(stats.dashboardMetrics),plain(all.dashboardMetrics));
    if(page === "attendance") assert.deepEqual(plain(stats.attendance),plain(all.attendance));
    else assert.equal(stats.attendance.eventGroupTrend.length,0);
    if(page === "dashboard") {
      assert.deepEqual(plain(stats.dashboardInsights),plain(all.dashboardInsights));
      assert.deepEqual(plain(stats.groupAttendanceSummary),plain(all.groupAttendanceSummary));
    }
    if(page === "groups") assert.deepEqual(plain(stats.groupPage),plain(all.groupPage));
    if(page === "calendar") assert.deepEqual(plain(stats.dashboardInsights.birthdayMonths),plain(all.dashboardInsights.birthdayMonths));
  }
  assert.equal(all.attendance.currentPresentCount,1);
  assert.equal(all.attendance.eventGroupTrend[0].excusedCount,1);
});
test("heavy page queries can omit history and filter child relations without filtering the roster", async () => {
  const queries=[];
  const client={from(table){ const entry={table,filters:[]};queries.push(entry);
    const q={select(s){entry.select=s;return q;},order(){return q;},eq(...args){entry.filters.push(args);return q;},then(resolve){return Promise.resolve({data:[],error:null}).then(resolve);}};return q;
  }};
  const {getDashboardData} = appModuleLoader()("src/lib/supabase/data.ts");
  await getDashboardData(client,undefined,{attendanceHistory:false,careFollowups:false,attendanceEvents:false});
  assert.ok(!queries.some(q=>q.table==="attendance_events"));
  assert.doesNotMatch(queries.find(q=>q.table==="members").select,/attendance_records|care_followups/);
  queries.length=0;
  await getDashboardData(client,undefined,{historyMemberId:"a"});
  assert.deepEqual(queries.find(q=>q.table==="members").filters,[["attendance_records.member_id","a"],["care_followups.member_id","a"]]);
});
test("all cron schedules survive JSON parsing", () => {
  const source=readFileSync(new URL("../vercel.json",import.meta.url),"utf8");
  assert.equal((source.match(/"crons"\s*:/g)||[]).length,1);
  assert.deepEqual(JSON.parse(source).crons.map(c=>c.path),["/api/cron/ensure-sunday-attendance","/api/cron/sync-new-family","/api/cron/web-push"]);
  assert.equal(JSON.parse(source).crons.at(-1).schedule,"*/5 * * * *");
});

test("loader keeps common attendance totals for every role and scopes raw member history", async () => {
  for (const role of ["owner","admin","leader","staff","assistant","welcome","member"]) {
    const calls=[];
    const roster=members.map((m,i)=>({...m,phone:"",address:"",notes:"",baptismStatus:"",groupName:"Group",authUserId:i===0?"auth":null,role:i===0?role:"member",groupId:i===2?"other":"g"}));
    const data={members:roster,groups,attendanceEvents:events,attendanceEventId:"w",attendanceDate:"2026-11-29",attendanceTitle:"주일 예배"};
    const mocks={
      "@/lib/supabase/env":{hasSupabaseEnv:()=>true},
      "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{
        rpc:async name=>{assert.equal(name,"get_dashboard_birthdays");return {data:{month:12,members:[]}};},
      },user:{id:"auth",email:"",user_metadata:{}}})},
      "@/lib/supabase/member-participation": { getParticipationHistory:async()=>null, attachParticipation:(members)=>members },
      "@/lib/supabase/data":{
        getOrCreateCurrentMember:async()=>({id:"a",groupId:"g",role,status:"active",needsOnboarding:false}),
        getDashboardData:async(_client,_event,options)=>{calls.push(options);return data;},
        getPublicDashboardData:async()=>{calls.push("common");return data;},
        getMemberStatusMessages:async()=>[{message:"Shared",updatedAt:new Date().toISOString()}],
        getHomeCalendarEvents:async()=>[],
        getFeedbackAlerts:async()=>[],getMemberLinkRequests:async()=>{calls.push("requests");return [];},getAttendanceExtraCounts:async()=>[],
        getCustomFieldDefinitions:async()=>[],getMyMemberStatusMessage:async()=>[],formatSupabaseError:String,
      },
    };
    const {getAppPageData,getHomePageData,getOperationsPageData,buildOperationsOverview}=appModuleLoader({mocks})("src/lib/app-page-data.ts");
    const home=await getHomePageData();
    assert.equal(home.status,"member-home",role);
    assert.equal(home.memberStatusMessages[0].message,"Shared");
    assert.deepEqual(calls,[]);
    assert.deepEqual(Object.keys(home).sort(), ["birthdays","calendarEvents","memberStatusMessages","status","today"]);
    const operations = await getOperationsPageData();
    if(role==="member") {
      assert.equal(operations.status,"restricted");
      assert.deepEqual(calls,[]);
    } else {
      assert.equal(operations.status,"ready");
      assert.equal(operations.globalStats.dashboardMetrics.totalMembers,3);
      const props = buildOperationsOverview(operations);
      assert.equal(calls[0].compactOverview, true);
      assert.equal(props.metrics.totalMembers, 3);
      assert.equal(props.summaries[0].memberCount, 2);
      assert.equal(props.summaries[0].averageWorshipRate, 50);
      assert.equal(props.attendanceShortcutEvent?.id, role === "welcome" ? undefined : "m");
      assert.doesNotMatch(JSON.stringify(props), /attendanceHistory|careFollowups|email|customFields|authUserId/);
    }
    calls.length=0;
    const result=await getAppPageData({page:"attendance"});
    assert.equal(result.status,"ready",result.message);
    assert.equal(calls[0].compactOverview,false);
    assert.equal(result.globalStats.attendance.currentPresentCount,1);
    assert.equal(calls.includes("requests"), ["owner","admin"].includes(role), role);
    assert.equal(calls[0].ensureSunday, ["owner","admin","leader","staff"].includes(role));
    assert.ok(calls.includes("common"));
    if(["staff","assistant","member"].includes(role)) assert.equal(result.members.find(m=>m.id==="c").attendanceHistory.length,0);
    calls.length=0;
    const profile=await getAppPageData({page:"profile"});
    assert.equal(profile.status,"ready",profile.message);
    assert.equal(calls[0].historyMemberId,undefined);
    for (const flag of ["attendanceEvents","attendanceHistory","careFollowups"]) {
      assert.equal(calls[0][flag], false, role + ": " + flag);
    }
    assert.ok(calls.includes("requests"),role);
    assert.equal(calls[0].ensureSunday,false);
    assert.ok(!calls.includes("common"));
    assert.equal(profile.globalStats.attendance.eventTrend.length,0);
  }
});

test("community notes read a scoped projection and profile queries only its own note", async () => {
  const {getMemberStatusMessages,getMyMemberStatusMessage} = appModuleLoader()("src/lib/supabase/data.ts");
  const note = {member_id:"other-group",member_name:"Other member",group_name:"Other group",message:"Shared note",updated_at:"2026-12-12T00:00:00Z"};
  const calls = [];
  const query = {
    select(fields){ calls.push(fields); return query; },
    eq(field,value){ calls.push([field,value]); return query; },
    maybeSingle(){ return {data:note,error:null}; },
  };
  const client = {
    from(table){ assert.equal(table,"member_status_messages"); return query; },
    async rpc(name){
      assert.equal(name,"get_community_notes");
      calls.push(name);
      return {data:[note],error:null};
    },
  };
  const board = await getMemberStatusMessages(client);
  assert.deepEqual(plain(board), [{memberId:"other-group",memberName:"Other member",groupName:"Other group",message:"Shared note",updatedAt:note.updated_at}]);
  assert.deepEqual(calls, ["get_community_notes"]);
  calls.length = 0;
  const own = await getMyMemberStatusMessage(client, "other-group");
  assert.equal(own[0]?.message, "Shared note");
  assert.deepEqual(calls, ["message, updated_at",["member_id","other-group"]]);
  assert.deepEqual(plain(await getMemberStatusMessages({ rpc: async () => ({ error: { code:"PGRST202" } }) })), []);
  await assert.rejects(getMemberStatusMessages({ rpc: async () => ({ error: new Error("RPC failure") }) }), /RPC failure/);
});
