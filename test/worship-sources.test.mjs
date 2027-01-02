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

test("early Sunday uses only date-specific sources until Seattle Monday, then locks the archive",async()=>{
  let today="2026-12-13",nextOpen=false,saved;
  const rpc=async(name,params)=>{
    if(name==="set_worship_week_open"){
      assert.equal(params.p_day,day);
      nextOpen=params.p_open;
      return {};
    }
    assert.equal(name,"worship_week");
    if(params.p_day===day && today==="2026-12-13" && !nextOpen) return {error:{message:"week_locked"}};
    if(params.p_materials) saved={checked:new Date().toISOString(),sourceRevision:params.p_revision+1,
      materials:today==="2026-12-13"?{...params.p_materials,sheetPending:true}:params.p_materials};
    return {data:{day:params.p_day,nextOpen,editor:true,tasks:{},sourceRevision:0,...saved}};
  };
  const {load,paths,scopes}=fixture({sunday:day,mocks:{
    "@/lib/prayer-meetings":{seattleDate:()=>today},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:"fixture"},supabase:{rpc}})},
    "@/lib/supabase/service-role":{createServiceRoleClient:assert.fail},
  }});
  const {worshipAction,setNextWorshipOpen,refreshWorshipWeek}=load("src/app/worship/actions.ts");
  assert.equal((await worshipAction({day,sync:0})).error,"wwLocked");
  assert.equal((await setNextWorshipOpen("2026-12-27",true)).error,"wwLocked");
  assert.equal(paths.length,0);
  assert.ok((await setNextWorshipOpen(day,true)).week.nextOpen);
  const early=await worshipAction({day,sync:0});
  assert.ok(early.week.materials.sheetPending);
  assert.equal(early.week.materials.digest,undefined);
  assert.equal(scopes.length,2);
  assert.doesNotMatch(JSON.stringify(paths),/spreadsheets/);
  today="2026-12-14";
  const current=await refreshWorshipWeek();
  assert.equal(current.week.materials.count,4);
  assert.equal(current.week.sourceRevision,2);
  const count=paths.length;
  assert.equal((await worshipAction({day:"2026-12-13",sync:0})).error,"wwPast");
  assert.equal(paths.length,count);
});

test("automatic worship refresh: Seattle Sunday, shared Google read, revision conflict and role lab isolation",async()=>{
  const initial={day,editor:true,tasks:{},sourceRevision:0};
  let saved;
  let user={id:"fixture"};
  const writes=[];
  const rpc=async(name,params)=>{
    assert.equal(name,"worship_week");
    assert.equal(params.p_day,day);
    if (!params.p_materials) return {data:saved ?? initial};
    writes.push(params);
    assert.deepEqual(Object.keys(params).sort(),["p_day","p_materials","p_revision"]);
    if (saved) return {error:{message:"changed"}};
    saved={...initial,checked:new Date().toISOString(),sourceRevision:1,materials:params.p_materials};
    return {data:saved};
  };
  const mocks={
    "@/lib/prayer-meetings":{seattleDate:()=>"2026-12-16"},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user,supabase:{rpc}})},
    "@/lib/supabase/service-role":{createServiceRoleClient:assert.fail},
  };
  const lab=fixture({mocks,lab:true});
  const labResult=await lab.load("src/app/worship/actions.ts").refreshWorshipWeek();
  assert.equal(labResult.week.sourceRevision,0);
  assert.equal(lab.paths.length,0);
  const {load,paths,scopes}=fixture({mocks});
  const {refreshWorshipWeek}=load("src/app/worship/actions.ts");
  user=null;
  assert.equal((await refreshWorshipWeek()).error,"wwForbidden");
  assert.equal(paths.length,0);
  user={id:"fixture"};
  const results=await Promise.all([refreshWorshipWeek(),refreshWorshipWeek()]);
  assert.equal(writes.length,2);
  assert.ok(writes.every(write=>write.p_revision===0));
  assert.ok(results.every(result=>result.week.sourceRevision===1 && result.week.materials.count===4));
  assert.equal(scopes.length,3);
  assert.equal((await refreshWorshipWeek()).week.sourceRevision,1);
  assert.equal(scopes.length,3);
  assert.ok(!paths.includes("/v1/responses"));
});

test("Drive: 20261213 category folders use the same evidence in diagnostics and sync",async()=>{
  const folder=(id,name)=>({id,name,mimeType:"application/vnd.google-apps.folder"});
  const sunday=[folder("praise","찬양"),folder("message","설교"),folder("news","광고")];
  const subfolders={sunday,praise:null,message:[{id:"a",name:"slides.zip",modifiedTime:"v1"}],
    news:[{id:"b",name:"광고.zip",modifiedTime:"v2"}]};
  const sundayDate="2026-12-13";
  const {api}=fixture({sunday:sundayDate,subfolders});
  const report=await api.diagnoseWorshipSources(sundayDate);
  const item=report.slides.items[0];
  assert.equal(item.name,"20261213");
  assert.equal(item.incomplete,false);
  assert.equal(item.files.length,5);
  assert.ok(item.files.find(f=>f.name==="설교 / slides.zip")?.sermon);
  assert.ok(item.files.find(f=>f.name==="광고 / 광고.zip")?.ads);
  const sync=()=>api.checkWorshipSources(sundayDate);
  const first=await sync();
  assert.ok(first.sermonZip && first.adsZip);
  assert.doesNotMatch(JSON.stringify(first),/slides.zip|광고/);
  subfolders.message[0].modifiedTime="v3";
  const changed=await sync();
  assert.notEqual(changed.sermonZip,first.sermonZip);
  assert.equal(changed.adsZip,first.adsZip);
  subfolders.news=[];
  subfolders.message=[folder("next","설교.zip"),{name:"광고.zip"},{name:"image.jpg"},
    {name:"slides.rar",mimeType:"application/vnd.google-apps.shortcut"}];
  const empty=await sync();
  assert.equal(empty.adsZip,undefined);
  assert.equal(empty.sermonZip,undefined);
  subfolders.news=null;
  assert.equal((await sync()).driveError,true);
  assert.equal((await api.diagnoseWorshipSources(sundayDate)).slides.items[0].incomplete,true);
  subfolders.news=[];
  sunday.push(folder("more","광고"));
  assert.equal((await sync()).driveError,true);
});

test("diagnostics: worship editors are not necessarily admins; no Google requests without explicit access",async()=>{
  let data={role:"admin",status:"active"};
  let user={id:"auth"};
  const mocks={
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user})},
    "@/lib/supabase/current-member-row":{getRenderMemberRow:async()=>({data})},
  };
  const {load,paths,scopes}=fixture({mocks});
  const {worshipDiagnostics:check}=load("src/lib/worship-diagnostics.ts");
  assert.equal((await check(day,true,false)).report,null);
  assert.equal(await check(day,false,true),null);
  assert.equal(await check("2026-12-14",true,true),null);
  const lab=fixture({mocks,lab:true});
  assert.equal(await lab.load("src/lib/worship-diagnostics.ts").worshipDiagnostics(day,true,true),null);
  assert.equal(lab.paths.length,0);
  for(const role of ["member","leader","staff","assistant","welcome"]) {
    data={role,status:"active"};
    assert.equal(await check(day,true,true),null);
  }
  data={role:"admin",status:"new"};
  assert.equal(await check(day,true,true),null);
  data={role:"owner",status:"care"};
  user=null;
  assert.equal(await check(day,true,true),null);
  assert.equal(paths.length,0);
  user={id:"auth"};
  assert.ok((await check(day,true,false)));
  data={role:"admin",status:"active"};
  const {report}=await check(day,true,true);
  assert.equal(report.slides.items[0].files[0].sermon,true);
  assert.equal(report.slides.items[0].files[1].ads,true);
  assert.equal(report.music.matched.length,1);
  assert.equal(report.music.archived.length,1);
  assert.doesNotMatch(JSON.stringify(report),/t\.sunday|t\.old|fake|modifiedTime|"id"/);
  assert.deepEqual(scopes.sort(),["documents.readonly","drive.metadata.readonly"].map(s=>"https://www.googleapis.com/auth/"+s));
  assert.ok(paths.every(path=>/^\/(?:token|drive\/|v1\/documents\/)/.test(path)));
});

test("diagnostics: distinguish candidates, duplicates and denied access without changing sync",async()=>{
  const {api}=fixture({folderNames:["기타_1220","20261213"],tabTitle:"행사 12/20"});
  const report=await api.diagnoseWorshipSources(day);
  assert.equal(report.slides.matched,0);
  assert.equal(report.slides.items.length,1);
  assert.equal(report.slides.items[0].name,"기타_1220");
  assert.equal(report.music.candidates.length,1);
  const sync=await api.checkWorshipSources(day);
  assert.equal(sync.folder,undefined);
  assert.equal(sync.tab,undefined);
  assert.doesNotMatch(JSON.stringify(sync),/기타|행사/);
  const denied=await fixture({missing:true,duplicate:true}).api.diagnoseWorshipSources(day);
  assert.equal(denied.slides,null);
  assert.equal(denied.music.matched.length,2);
  const multi=await fixture({folderNames:Array(6).fill(day)}).api.diagnoseWorshipSources(day);
  assert.equal(multi.slides.matched,6);
  assert.equal(multi.slides.items.length,4);
});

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

test("native setlists preserve the previous reference without reading Google Docs", async () => {
  const { api, paths } = sourceFixture({ sheetRows: rows });
  const check = await api.checkWorshipSources(day, false, { tab: "t.previous" });
  assert.equal(check.tab, "t.previous");
  assert.ok(check.sermonZip && check.digest);
  assert.ok(!paths.some(path => path.startsWith("/v1/documents/")));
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

test("worship host draft: live unconfirmed notices allow drafts but not AI; recheck sources and access",async()=>{
  const digest="a".repeat(64);
  let reads=0, access=true, revoked=false, changed=false;
  const week={editor:true,basis:{script:digest},materials:{digest},tasks:{ads:{state:"done",basis:digest}}};
  const load=createPrayerModuleLoader({mocks:{
    "server-only":{},
    "@/lib/bulletin-generation-server":{rewriteWorshipItem:async input=>{
      assert.doesNotMatch(JSON.stringify(input),/private name|Opening B/);
      return {text:input.instructions==="change time"?"오후 8시":"새로운 안내입니다.",warnings:[]};
    }}, "@/lib/supabase/service-role":{},
    "@/lib/bulletin-worship-sync-server":{syncBulletinWorshipDraft:async()=>{throw new Error("unexpected draft sync");}},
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
  delete week.tasks.ads;
  week.materials.sheetError=true;
  assert.ok((await hostDraft(day)).error);
  delete week.materials.sheetError;
  week.materials.sheetPending=true;
  assert.ok((await hostDraft(day)).error);
  delete week.materials.sheetPending;
  assert.equal(reads,0);
  const {text}=await hostDraft(day);
  assert.equal(text.match(/Opening/g).length,3);
  assert.doesNotMatch(text,/Closing/);
  const rewrite=instructions=>load("src/app/worship/actions.ts").hostDraft(day,digest,
    {...hostFields(day),source:digest,birthdays:"private name",instructions},"all",text,
    {kind:"start",title:"One",body:"Opening A"});
  assert.equal((await rewrite("짧게")).error,"wwCheckAds");
  assert.equal(reads,1);
  changed=true;
  assert.equal((await hostDraft(day)).error,"wwSheetChanged");
  changed=false;
  week.tasks.ads={state:"done",basis:"b".repeat(64)};
  assert.equal((await hostDraft(day)).text,text);
  assert.equal((await rewrite("짧게")).error,"wwCheckAds");
  week.tasks.ads.basis=digest;
  assert.equal((await rewrite("짧게")).text,"새로운 안내입니다.");
  assert.equal((await rewrite("change time")).error,"mcFacts");
  changed=true;
  assert.equal((await hostDraft(day)).error,"wwSheetChanged");
  changed=false;
  revoked=true;
  assert.equal((await hostDraft(day)).error,"wwSheetChanged");
});
