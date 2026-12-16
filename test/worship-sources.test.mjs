import assert from "node:assert/strict";
import { sourceFixture } from "./helpers/worship-sources.mjs";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";

const day = "2026-12-20";
const header = ["순서","제목","세부 내용","종류","링크"];
const rows = [
  ["예배 시작광고"],header,["1","One","Opening A"],["2","Two","Opening B"],["3","Three","Opening C"],[],
  ["예배 후 광고 (매월 첫째 주)"],header,["1","Four","Closing D"],
];

const fixture=(options={})=>sourceFixture({sheetRows:rows,...options});

test("worship: select the live M/D tab, never a previous Sunday or an archived tab",async()=>{
  const {api,paths}=fixture({tabTitle:"12/13",archivedTitle:"12/6"});
  assert.equal((await api.checkWorshipSources("2026-12-13")).tab,"t.sunday");
  assert.equal((await api.checkWorshipSources("2026-12-06")).tab,undefined);
  assert.equal((await api.checkWorshipSources(day)).tab,undefined);
  assert.equal((await fixture({tabTitle:"12/6"}).api.checkWorshipSources("2026-12-06")).tab,"t.sunday");
  assert.ok(!paths.includes("/v1/responses"));
});

test("worship: accept labeled Sunday folders but never pick a duplicate or an archived week",async()=>{
  const check=folderNames=>fixture({folderNames}).api.checkWorshipSources("2026-12-13");
  const result=await check(["[뉴웨이브] 주일예배_20261213","Archived 12/13","주일예배 2025-12-13"]);
  assert.equal(result.folder,"sunday");
  assert.ok(result.sermonZip && result.adsZip);
  assert.equal((await check(["뉴웨이브 12/13","20261213"])).driveError,true);
  assert.equal((await check(["주일 12/6","12/13/2025","보관 12/13","12/130"])).folder,undefined);
});

test("worship sources: read-only scoped tokens, paged archives, no sheet content in snapshot",async()=>{
  const {api,scopes}=fixture();
  const result=await api.checkWorshipSources(day);
  assert.equal(result.tab,"t.sunday");
  assert.equal(result.folder,"sunday");
  assert.equal(result.count,4);
  for(const field of ["sermonZip","adsZip","digest"]) assert.match(result[field],/^[0-9a-f]{64}$/);
  assert.doesNotMatch(JSON.stringify(result),/Opening|Closing|fake/);
  assert.deepEqual(scopes.sort(),["documents.readonly","drive.metadata.readonly","spreadsheets.readonly"].map(s=>"https://www.googleapis.com/auth/"+s));
  const {links}=api.withLinks({day,materials:result});
  assert.equal(links.sermon,undefined);
  assert.equal(links.bulletin,undefined);
  assert.equal(new URL(links.ads).hash,"#gid=7");
  assert.match(links.music,/tab=t\.sunday$/);
  assert.match(links.adSlides,/folders\/sunday$/);
});

test("worship sources: ambiguous tabs and denied folders are not missing uploads; role lab never calls external services",async()=>{
  const partial=await fixture({duplicate:true,missing:true}).api.checkWorshipSources(day);
  assert.equal(partial.docsError,true);
  assert.equal(partial.driveError,true);
  assert.equal(partial.count,4);
  const lab=fixture({lab:true});
  const disabled=await lab.api.checkWorshipSources(day);
  assert.equal(disabled.sheetError,true);
  assert.deepEqual(lab.paths,[]);
});

test("worship: never fall back to gid zero or week-mismatched material",async()=>{
  await assert.rejects(fixture({tabName:"지난 주"}).api.announcements(day));
  await assert.rejects(fixture({sheetRows:[["예배 시작광고 2026-12-13"],...rows.slice(1)]}).api.announcements(day),/wrong_week/);
  assert.notEqual((await fixture().api.announcements(day)).digest,(await fixture().api.announcements("2026-12-13")).digest);
  const late=rows.map(row=>row[0]?.startsWith("예배 후")?["예배 후 광고 12월 13일"]:row);
  const conflict=await fixture({sheetRows:late}).api.checkWorshipSources(day);
  assert.equal(conflict.sheetIssue,"wrong_week");
  assert.equal(conflict.sheetError,true);
  assert.equal(conflict.digest,undefined);
  const upcoming=rows.map(row=>row[0]==="1"?["1","성탄예배","12월 25일 오전 11시"]:row);
  assert.equal((await fixture({sheetRows:upcoming}).api.checkWorshipSources(day)).sheetError,undefined);
  assert.equal((await fixture({sheetRows:rows.slice(-3)}).api.checkWorshipSources(day)).sheetIssue,"no_opening");
  assert.equal((await fixture({sheetRows:[["bad"]]}).api.checkWorshipSources(day)).sheetIssue,"layout");
  const badLink=[...rows,["2","신청","내용","","broken link"]];
  assert.equal((await fixture({sheetRows:badLink}).api.checkWorshipSources(day)).sheetIssue,"ambiguous_link");
});

test("worship: sheet headings preserve trailing years without treating a time as a year",async()=>{
  const sheetRows=rows.map(row=>[...row]);
  const {api}=fixture({sheetRows});
  for (const label of ["12/20/2025","12.20.25","12 20 2025","12/20/2026 · 12/20/2025"]) {
    sheetRows[6][0]="예배 후 광고 "+label;
    await assert.rejects(api.announcements(day),/wrong_week/,label);
  }
  for (const label of ["12/20/2026","12-20-26","12 20 2026","12/20 10:00 예배"]) {
    sheetRows[6][0]="예배 후 광고 "+label;
    assert.equal((await api.announcements(day)).rows.at(-1).phase,"end",label);
  }
});

test("worship host draft: requires current approval and sheet access before and after reading",async()=>{
  const digest="a".repeat(64);
  let reads=0, access=true, revoked=false, changed=false;
  const week={editor:true,basis:{script:digest},materials:{digest},tasks:{ads:{state:"done",basis:digest}}};
  const load=createPrayerModuleLoader({mocks:{
    "@/lib/bulletin-generation-server":{rewriteWorshipItem:async input=>{
      assert.doesNotMatch(JSON.stringify(input),/private name|Opening B/);
      return {text:input.instructions==="change time"?"오후 8시":"새로운 안내입니다.",warnings:[]};
    }}, "@/lib/supabase/service-role":{},
    "@/lib/prayer-meetings":{seattleDate:()=>day},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{},supabase:{rpc:async()=>({
      data:{...week,canImport:access},
    })}})},
    "@/lib/worship-sources":{announcements:async()=>{
      reads++;
      if(revoked) access=false;
      return {digest:changed?"b".repeat(64):digest,rows:rows.filter(r=>/^\d+$/.test(r[0])).map(([,title,body])=>({
        phase:title==="Four"?"end":"start",title,body,
      }))};
    }},
  }});
  const {hostFields}=load("src/lib/worship-mc.ts");
  const hostDraft=(date)=>load("src/app/worship/actions.ts").hostDraft(date,digest,{...hostFields(day),source:digest},"all","");
  assert.equal((await hostDraft("2026-12-13")).error,"wwError");
  access=false;
  assert.equal((await hostDraft(day)).error,"wwCheckAds");
  assert.equal(reads,0);
  access=true;
  const {text}=await hostDraft(day);
  assert.equal(text.match(/Opening/g).length,3);
  assert.doesNotMatch(text,/Closing/);
  const rewrite=instructions=>load("src/app/worship/actions.ts").hostDraft(day,digest,
    {...hostFields(day),source:digest,birthdays:"private name",instructions},"all",text,
    {kind:"start",title:"One",body:"Opening A"});
  assert.equal((await rewrite("짧게")).text,"새로운 안내입니다.");
  assert.equal((await rewrite("change time")).error,"mcFacts");
  changed=true;
  assert.equal((await hostDraft(day)).error,"wwSheetChanged");
  changed=false;
  revoked=true;
  assert.equal((await hostDraft(day)).error,"wwSheetChanged");
});
