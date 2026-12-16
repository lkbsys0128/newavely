import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";

const day = "2026-12-20";
const key = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({type:"pkcs8",format:"pem"});
const header = ["순서","제목","세부 내용","종류","링크"];
const rows = [
  ["예배 시작광고"],header,["1","One","Opening A"],["2","Two","Opening B"],["3","Three","Opening C"],[],
  ["예배 후 광고 (매월 첫째 주)"],header,["1","Four","Closing D"],
];

function fixture({ duplicate=false, missing=false, lab=false, sheetRows=rows,tabName="이번주 광고" }={}) {
  const scopes=[];
  const paths=[];
  const env={ GOOGLE_SERVICE_ACCOUNT_EMAIL:"test@example.invalid", GOOGLE_PRIVATE_KEY:key,
    ROLE_LAB_ENABLED:lab ? "true" : "false" };
  const load=createPrayerModuleLoader({env, mocks:{"server-only":{}},fetch:async(input, options)=>{
    const url=new URL(input);
    paths.push(url.pathname);
    if(url.hostname==="oauth2.googleapis.com") {
      const payload=options.body.get("assertion").split(".")[1];
      scopes.push(JSON.parse(Buffer.from(payload,"base64url")).scope);
      return Response.json({access_token:"fake"});
    }
    assert.equal(options.method ?? "GET","GET");
    assert.equal(options.headers.Authorization,"Bearer fake");
    if (url.hostname==="docs.googleapis.com") {
      assert.equal(url.searchParams.get("fields"),"tabs(tabProperties(title,tabId))");
      const tab={tabProperties:{title:"12/20",tabId:"t.sunday"}};
      return Response.json({tabs:[tab,...(duplicate?[tab]:[]),{tabProperties:{title:"Archived"},childTabs:[tab]}]});
    }
    if(url.hostname==="sheets.googleapis.com") {
      if (!url.searchParams.has("ranges")) return Response.json({sheets:[{properties:{sheetId:0,title:"지난주 광고"}},{properties:{sheetId:7,title:tabName,gridProperties:{rowCount:28}}}]});
      assert.equal(url.searchParams.get("ranges"),"'이번주 광고'!A1:E28");
      const rowData=sheetRows.map(row=>({values:row.map(formattedValue=>({formattedValue}))}));
      return Response.json({sheets:[{data:[{rowData}]}]});
    }
    assert.equal(url.hostname,"www.googleapis.com");
    if(!url.searchParams.has("q")) return missing ? new Response("not found",{status:404}) : Response.json({id:"root"});
    if(url.searchParams.get("q").startsWith("'sunday'")) return Response.json({files:[
      {name:"설교.zip",id:"sermon",modifiedTime:"2026-12-18"},
      {name:"광고.zip",id:"ads",modifiedTime:"2026-12-18"},
    ]});
    if(!url.searchParams.has("pageToken")) return Response.json({files:[],nextPageToken:"next"});
    return Response.json({files:[{name:"20261220",id:"sunday"}]});
  }});
  return {api:load("src/lib/worship-sources.ts"), scopes, paths};
}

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
