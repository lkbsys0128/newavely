import assert from "node:assert/strict";
import test from "node:test";
import {createElement} from "react";
import {renderToStaticMarkup} from "react-dom/server";
import {load} from "cheerio";
import {appModuleLoader} from "./helpers/load-app-module.mjs";

test("feedback paging finds the oldest open request without broadening the reporter scope", async () => {
  const {getAdminFeedbackMessages}=appModuleLoader()("src/lib/supabase/data.ts");
  const rows=Array.from({length:106},(_,i)=>({
    id:String(i).padStart(3,"0"),reporter_member_id:i%2?"mine":"other",
    category:"feature",title:"Request "+i,message:"Details",status:i===0?"open":"closed",
    admin_note:null,created_at:new Date(Date.UTC(2026,0,i+1)).toISOString(),updated_at:"",resolved_at:null,reporter:null,
  })).reverse();
  function table(){
    let list=rows;
    return {
      from(name){assert.equal(name,"admin_feedback_messages");return this;},
      select(){return this;},order(){return this;},
      eq(key,value){assert.equal(key,"reporter_member_id");list=list.filter(r=>r[key]===value);return this;},
      in(key,values){assert.equal(key,"status");list=list.filter(r=>values.includes(r[key]));return this;},
      range(from,to){assert.equal(to-from,50);return {data:list.slice(from,to+1)};},
    };
  }
  assert.deepEqual(Array.from(await getAdminFeedbackMessages(table(),"mine",true,{page:0}),r=>r.id),["000"]);
  const all=await getAdminFeedbackMessages(table(),"mine",true,{filter:"all",page:2});
  assert.equal(all.length,6);
  assert.equal(all.at(-1).id,"000");
  const own=await getAdminFeedbackMessages(table(),"mine",false,{filter:"all",page:0});
  assert.equal(own.length,51);
  assert.ok(own.every(row=>row.reporterMemberId==="mine"));
  assert.equal((await getAdminFeedbackMessages(table(),"mine",false,{filter:"active",page:0})).length,0);
  assert.equal((await getAdminFeedbackMessages(table(),"mine",false,{filter:"all",page:1})).length,3);
});

test("greeting-only AI is actionable only with complete sermon metadata; full script still works without it", () => {
  const app=appModuleLoader({mocks:{
    "@/components/language-provider":{useLanguage:()=>({locale:"en",t:key=>key})},
    "./script-greeting":{regenerateScriptGreeting:async()=>{throw new Error("not called");}},
    "next/link":({children,href})=>createElement("a",{href},children),
  }});
  const {GreetingWriter}=app("src/app/worship/greeting-writer.tsx");
  const {createScript,hostFields}=app("src/lib/worship-mc.ts");
  const {greetingTarget}=app("src/lib/worship-greeting.ts");
  const day="2027-01-03";
  const host=hostFields(day);
  const text=createScript([{phase:"start",title:"예배 환영",body:""}],host);
  assert.ok(greetingTarget(text));
  for(const [title,passage] of [["",""],["Title",""],["","John 1:1"],["Title","John 1:1"]]){
    const week={day,editor:true,canSermon:true,tasks:{},sermonInfo:{title,passage}};
    const $=load(renderToStaticMarkup(createElement(GreetingWriter,{week,text,host,preview:false,busy:false,setBusy(){},apply(){}})));
    assert.equal($("button").is("[disabled]"),!(title&&passage));
    if(!title||!passage) assert.equal($("a").attr("href"),"/sermons?date="+day);
  }
});
