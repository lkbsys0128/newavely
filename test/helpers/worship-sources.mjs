import assert from "node:assert/strict";
import { generateKeyPairSync } from "node:crypto";
import { createPrayerModuleLoader } from "./load-prayer-module.mjs";

// Synthetic Google and OpenAI HTTP responses only. No requests leave this loader.
const key = generateKeyPairSync("rsa", { modulusLength: 2048 }).privateKey.export({type:"pkcs8",format:"pem"});
export function sourceFixture({sheetRows,duplicate=false,missing=false,lab=false,tabName="이번주 광고",
  mocks={},sunday="2026-12-20",rewrite,tabTitle=sunday,archivedTitle=tabTitle,
  folderNames=[sunday.replaceAll("-","")],subfolders}={}) {
  const scopes=[];
  const paths=[];
  const env={ BULLETIN_AI_ENABLED:"true", BULLETIN_AI_MODEL:"test-model", OPENAI_API_KEY:"local-only", GOOGLE_SERVICE_ACCOUNT_EMAIL:"test@example.invalid", GOOGLE_PRIVATE_KEY:key,
    ROLE_LAB_ENABLED:lab ? "true" : "false" };
  const load=createPrayerModuleLoader({env, mocks:{"server-only":{},...mocks},fetch:async(input, options)=>{
    const url=new URL(input);
    paths.push(url.pathname);
    if (url.hostname==="api.openai.com") {
      assert.equal(url.pathname,"/v1/responses");
      assert.equal(options.headers.Authorization,"Bearer local-only");
      const body=JSON.parse(options.body);
      assert.equal(body.store,false);
      assert.equal(body.text.format.name,"worship_mc");
      const candidate=rewrite(JSON.parse(body.input));
      return Response.json({status:"completed",output:[{type:"message",content:[
        {type:"output_text",text:JSON.stringify(candidate)}
      ]}]});
    }
    if(url.hostname==="oauth2.googleapis.com") {
      const payload=options.body.get("assertion").split(".")[1];
      scopes.push(JSON.parse(Buffer.from(payload,"base64url")).scope);
      return Response.json({access_token:"fake"});
    }
    assert.equal(options.method ?? "GET","GET");
    assert.equal(options.headers.Authorization,"Bearer fake");
    if (url.hostname==="docs.googleapis.com") {
      assert.ok(["tabs(tabProperties(title,tabId))","tabs(tabProperties(title,tabId),childTabs(tabProperties(title,tabId)))"]
        .includes(url.searchParams.get("fields")));
      const tab={tabProperties:{title:tabTitle,tabId:"t.sunday"}};
      const archived={tabProperties:{title:archivedTitle,tabId:"t.old"}};
      return Response.json({tabs:[tab,...(duplicate?[tab]:[]),{tabProperties:{title:"Archived"},childTabs:[archived]}]});
    }
    if(url.hostname==="sheets.googleapis.com") {
      if (!url.searchParams.has("ranges")) return Response.json({sheets:[{properties:{sheetId:0,title:"지난주 광고"}},{properties:{sheetId:7,title:tabName,gridProperties:{rowCount:28}}}]});
      assert.equal(url.searchParams.get("ranges"),"'이번주 광고'!A1:E28");
      const rowData=sheetRows.map(row=>({values:row.map(formattedValue=>({formattedValue}))}));
      return Response.json({sheets:[{data:[{rowData}]}]});
    }
    assert.equal(url.hostname,"www.googleapis.com");
    if(!url.searchParams.has("q")) return missing ? new Response("not found",{status:404}) : Response.json({id:"root"});
    const parent=url.searchParams.get("q").split("'")[1];
    if(subfolders && Object.hasOwn(subfolders,parent)) {
      const files=subfolders[parent];
      return files ? Response.json({files}) : new Response("denied",{status:403});
    }
    if(url.searchParams.get("q").startsWith("'sunday'")) return Response.json({files:[
      {name:"설교.zip",id:"sermon",modifiedTime:"2026-12-18"},
      {name:"광고.zip",id:"ads",modifiedTime:"2026-12-18"},
    ]});
    if(!url.searchParams.has("pageToken")) return Response.json({files:[],nextPageToken:"next"});
    return Response.json({files:folderNames.map((name,i)=>({name,id:i===0?"sunday":"other"+i}))});
  }});
  return {load,api:load("src/lib/worship-sources.ts"), scopes, paths};
}
