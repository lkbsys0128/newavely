import assert from "node:assert/strict";
import test from "node:test";
import { createPrayerModuleLoader } from "./helpers/load-prayer-module.mjs";
import { loadTsModule } from "./load-ts-module.mjs";

const base = "../src/app/worship/announcements/";
const { reuseDesign, archiveDesigns } = loadTsModule(base+"archive-design.ts");
const { projectFile } = loadTsModule(base+"studio-project.ts");
const { coverFrame } = loadTsModule(base+"layer-cover.ts");
const day = "2027-01-03";
const owner = "current-editor";
const file = "a".repeat(64)+".json";
const current = { title:"이번 주", body:"새 일정", posterDay: day, url:"https://example.org/current",
  phase:"end", theme:"notice", miri:"current", checked:true };
const prior = { ...current, title:"지난 주", body:"이전 일정", url:"https://example.org/past",
  theme:"sky", typography:"bulletin", composition:"arch", photo:"data:image/jpeg;base64,AAAA", miri:"past" };

test("selective reuse copies the design, never prior copy, links, phase, review or date",()=>{
  const json = projectFile("2026-12-27",2,[prior],true);
  const [loaded] = archiveDesigns(json);
  const slide = reuseDesign(current,loaded);
  for (const key of ["title","body","posterDay","url","phase","miri"]) assert.equal(slide[key],current[key]);
  for (const key of ["theme","photo","composition","typography"]) assert.equal(slide[key],prior[key]);
  assert.equal(slide.review,true);
  assert.equal(slide.checked,false);
  assert.equal(current.checked,true);
  const frame = coverFrame("city",false);
  frame.cover.text = "Last year";
  assert.notEqual(reuseDesign(current,{...prior,frame}).frame.cover.text,"Last year");
  const finished = reuseDesign(current,{...prior,finished:"png"});
  assert.equal(finished.finished,"png");
  assert.equal(finished.checked,false);
  assert.equal(finished.url,current.url);
  assert.equal(reuseDesign(finished,prior).finished,undefined);
});

test("archive rejects invalid projects, remote images, wrong Sunday or wrong edition",()=>{
  const json = projectFile(day,5,[prior],false);
  assert.throws(()=>archiveDesigns(json,{day,revision:4}));
  for (const raw of [projectFile("2027-01-04",5,[prior],false),projectFile(day,5,[],false),
    projectFile(day,5,[{...prior,photo:"https://example.org/picture"}],false),
    projectFile(day,5,[{...prior,typography:"external"}],false)]) assert.throws(()=>archiveDesigns(raw));
});

function api({env={},approved=false,allowed=true}={}) {
  const calls = [];
  const store = {
    list:async(path,options)=>{
      calls.push([path,options.sortBy?.column,options.sortBy?.order]);
      if (!path) return {data:[{name:"drafts"},{name:"2027-01-10"},{name:"2026-12-27"}]};
      if (path.startsWith("artwork/")) return {data:[{name:file,metadata:{size:200},updated_at:"now"}]};
      if (path.startsWith("drafts/")) return {data:[{name:"current.json",updated_at:"before"}]};
      return {data:[]};
    },
    createSignedUploadUrl:async(path,{upsert})=>{calls.push([path,upsert]);return {data:{signedUrl:"upload"}};},
    createSignedUrl:async(path,ttl)=>{calls.push([path,ttl]);return {data:{signedUrl:"read"}};},
    createSignedUrls:async(paths,ttl)=>{calls.push([paths[0],ttl]);return {data:[{signedUrl:"view"}]};},
  };
  const storage={getBucket:async()=>({data:{public:false,file_size_limit:32000000,allowed_mime_types:["application/json"]}}),
    from:id=>{assert.equal(id,"newavely-poster-projects");return store;}};
  const load=createPrayerModuleLoader({
    env:{VERCEL_ENV:"production",NEXT_PUBLIC_SUPABASE_URL:"https://pyunaujrwxyymjdqcjtx.supabase.co",
      SUPABASE_SERVICE_ROLE_KEY:"fictional",...env},
    mocks:{"server-only":{}, "@supabase/supabase-js":{},
      "@/lib/supabase/service-role":{createServiceRoleClient:()=>({storage})},
      "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{id:owner}})},
      "./slide-action":{readSlideSource:async()=>allowed?{revision:5,approved,approvedAt:approved?"now":null}:null,
        checkSlideApproval:async()=>allowed&&approved?"ok":"denied"},
    }});
  return {...load("src/app/worship/announcements/project-archive.ts"),calls};
}

test("drafts are private, detect changes and cannot silently become team approvals",async()=>{
  const a=api();
  assert.equal((await a.personalProject(day,5,"other","open","before")).status,"denied");
  assert.equal((await a.personalProject(day,4,owner,"write","before")).status,"changed");
  assert.equal((await a.prepareTeamUpload(day,5)).status,"denied");
  assert.equal(await a.pastProjects(day),null);
  assert.equal(a.calls.length,0);
  assert.equal((await a.personalProject(day,5,owner,"write","stale")).value.conflict,true);
  assert.equal((await a.personalProject(day,5,owner,"open","before")).value.url,"read");
  assert.deepEqual(a.calls.at(-1),["drafts/"+owner+"/"+day+"/current.json",30]);
  assert.equal((await a.personalProject(day,5,owner,"write","before")).value.url,"upload");
  assert.deepEqual(a.calls.at(-1),["drafts/"+owner+"/"+day+"/current.json",true]);
});

test("uploads are scoped, most recently used first; archives exclude private folders",async()=>{
  const a=api({approved:true});
  assert.equal((await a.prepareArtwork(day,5,owner,"../"+file)).status,"denied");
  assert.equal((await a.recentArtwork(day,5,"other")).status,"denied");
  assert.equal((await a.prepareArtwork(day,5,owner,file)).status,"ok");
  assert.deepEqual(a.calls.at(-1),["artwork/"+owner+"/"+file,true]);
  assert.equal((await a.recentArtwork(day,5,owner)).value[0].url,"view");
  assert.deepEqual(a.calls.at(-2),["artwork/"+owner,"updated_at","desc"]);
  assert.equal((await a.archiveDays(day,owner,5)).value.join(","),"2026-12-27");
  assert.equal((await a.pastProjects(day)).revision,5);
});

test("production accepts the configured root URL with or without its final slash only",async()=>{
  const base = "https://pyunaujrwxyymjdqcjtx.supabase.co";
  for (const suffix of ["", "/", "//", "/path", "?q=x", ".invalid", "/#x"]) {
    const a = api({env:{NEXT_PUBLIC_SUPABASE_URL:base+suffix}});
    const result = await a.personalProject(day,5,owner,"inspect");
    assert.equal(result.status, suffix === "" || suffix === "/" ? "ok" : "unavailable");
  }
});

test("unprivileged, role lab and nonproduction projects cannot touch production storage",async()=>{
  for (const config of [{allowed:false},{env:{ROLE_LAB_ENABLED:"true"}},{env:{VERCEL_ENV:"preview"}},
    {env:{NEXT_PUBLIC_SUPABASE_URL:"https://other.example"}}]){
    const a=api(config);
    assert.notEqual((await a.recentArtwork(day,5,owner)).status,"ok");
    assert.notEqual((await a.personalProject(day,5,owner,"inspect")).status,"ok");
    assert.equal(a.calls.length,0);
  }
});
