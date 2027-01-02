import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const { unstable_doesMiddlewareMatch } = createRequire(import.meta.url)("next/experimental/testing/server");
const { config } = appModuleLoader()("middleware.ts");
const matches = (url, cookies = {}) => unstable_doesMiddlewareMatch({config, url, cookies, headers:{rsc:"1"}});

test("session refresh propagates cookies once; sign-out and capability routes do not compete", async () => {
  const { NextRequest } = createRequire(import.meta.url)("next/server");
  let checks = 0;
  const session = appModuleLoader({mocks:{
    "@/lib/supabase/env": {hasSupabaseEnv:()=>true, getSupabaseEnv:()=>({})},
    "@supabase/ssr": {createServerClient:(_, __, {cookies})=>({auth:{getUser:async()=>{
      checks++;
      assert.equal(cookies.getAll().find(c=>c.name==="session").value,"old");
      cookies.setAll([{name:"session",value:"new",options:{path:"/",httpOnly:true}}]);
    }}})},
  }})("src/lib/supabase/middleware.ts");
  const {middleware} = appModuleLoader({mocks:{"@/lib/supabase/middleware":session}})("middleware.ts");
  for (const [path, method, refresh] of [
    ["/members","GET",true], ["/bulletin","GET",true], ["/auth/callback","GET",true],
    ["/auth/sign-out","POST",false], ["/api/prayer-agent/mcp","POST",false],
  ]) {
    const request = new NextRequest("https://fixture.test"+path,{method,headers:{cookie:"session=old",rsc:"1"}});
    const prior = checks;
    const response = await middleware(request);
    assert.equal(checks-prior,Number(refresh));
    assert.equal(request.cookies.get("session").value,refresh?"new":"old");
    assert.equal(response.cookies.get("session")?.value,refresh?"new":undefined);
    if (refresh) assert.equal(response.cookies.get("session").httpOnly,true);
  }
});

test("prayer workflow retries result checks only, stopping on success or one final timeout", async () => {
  for (const completeAt of [2, Infinity]) {
    const checks = [];
    let waits = 0;
    const input = {date:"2026-12-16"};
    const {finishPrayerGeneration} = appModuleLoader({globals:{console:{info(){}}},mocks:{
      workflow:{sleep:async interval=>{assert.equal(interval,"20s");waits++;}},
      "@/lib/prayer-response-completion":{completePrayerResponse:async(id,value,timeout)=>{
        checks.push({id,value,timeout});
        if (checks.length===1) throw new Error("transport");
        return checks.length===completeAt;
      }},
    }})("src/workflows/prayer-generation.ts");
    await finishPrayerGeneration("fixture",input);
    assert.equal(checks.length,Math.min(completeAt,91));
    assert.equal(waits,checks.length-1);
    for (const [index,check] of checks.entries()) {
      assert.deepEqual(check,{id:"fixture",value:input,timeout:index===90});
    }
  }
});

test("home checks registration before notes and never reuses viewer results", async () => {
  let id;
  let notes = 0;
  let calendar = 0;
  let birthdays = 0;
  const mocks = {
    "@/lib/supabase/env": {hasSupabaseEnv:()=>true},
    "@/lib/supabase/request-auth": {getRequestAuth:async()=>({user:id ? {id} : null, supabase:{id, rpc: async key => {
      assert.equal(key, "get_dashboard_birthdays");
      birthdays++;
      return { data: { month: 12, members: [] } };
    }}})},
    "@/lib/supabase/data": {
      getOrCreateCurrentMember: async client => ({
        id:client.id, role:"member", needsOnboarding:client.id==="pending",
      }),
      getMemberLinkRequests: async () => [],
      getHomeCalendarEvents: async () => { calendar++; return []; },
      getMemberStatusMessages: async client => {
        notes++;
        return [
          {message:"old", updatedAt:"2000-01-01T12:00:00Z"},
          {message:client.id, updatedAt:new Date().toISOString()},
        ];
      },
    },
  };
  const {getHomePageData} = appModuleLoader({mocks})("src/lib/app-page-data.ts");
  assert.equal((await getHomePageData()).status,"auth");
  id = "pending";
  assert.equal((await getHomePageData()).status,"onboarding");
  assert.deepEqual([notes, calendar, birthdays], [0, 0, 0]);
  const results = await Promise.all(["first","second"].map(viewer => {
    id = viewer;
    return getHomePageData();
  }));
  assert.deepEqual([notes, calendar, birthdays], [2, 2, 2]);
  for (const [index, expected] of ["first","second"].entries()) {
    assert.deepEqual(Object.keys(results[index]).sort(), ["birthdays","calendarEvents","memberStatusMessages","status","today"]);
    assert.equal(results[index].memberStatusMessages.length,1);
    assert.equal(results[index].memberStatusMessages[0].message,expected);
  }
});

test("the static release snapshot alone bypasses auth even with session cookies", () => {
  const cookies = { "sb-test-auth-token.0": "chunk" };
  assert.equal(matches("/api/release-features", cookies), false);
  for (const url of ["/api/release-features/private", "/api/release-features-extra", "/api/member-space"]) {
    assert.equal(matches(url, cookies), true);
  }
});

test("only an empty cookie jar skips refresh on exact public routes", () => {
  for (const url of ["/", "/bulletin/public", "/guide", "/prayer?id=example", "/prayer-request", "/links", "/privacy", "/api/seasonal-setting"]) {
    assert.equal(matches(url), false, url);
    for (const cookies of [{locale:"ko"}, {"sb-test-auth-token.1":"chunk"}, {custom:"expired"}]) {
      assert.equal(matches(url, cookies), true, url);
    }
  }
  for (const url of ["/bulletin", "/auth/callback", "/auth/sign-out", "/api/member-space", "/members", "/attendance",
    "/bulletin/sermon/date", "/prayer-extra", "/prayer-request/nested", "/privacy-extra", "/role-lab", "/permissions", "/space", "/api/cron/sync-new-family"]) {
    assert.equal(matches(url), true, url);
  }
  for (const url of ["/_next/static/test.js", "/_next/image", "/.well-known/workflow/v1/flow", "/tree.svg"]) {
    assert.equal(matches(url, {locale:"en"}), false, url);
  }
});
