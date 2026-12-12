import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRequire} from "node:module";
import vm from "node:vm";
import ts from "typescript";
import sharp from "sharp";
const require=createRequire(import.meta.url);
const id="11111111-1111-4111-8111-111111111111";
function load(path,mocks) {
 const source=readFileSync(new URL(path,import.meta.url),"utf8");
 const compiled=ts.transpileModule(source,{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2022,esModuleInterop:true}}).outputText;
 const compiledModule={exports:{}};
 vm.runInNewContext(compiled,{module:compiledModule,exports:compiledModule.exports,require:name=>mocks[name]??require(name),Buffer,File,Blob,FormData,Response,URL});
 return compiledModule.exports;
}
function fixture(options={}) {
 const calls=[];
 const storage={upload:async(path,bytes,config)=>{calls.push({kind:"upload",path,bytes,config});return {error:null};},remove:async paths=>{calls.push({kind:"remove",paths});return {error:null};},download:async()=>options.download??{data:new Blob(["jpeg"]),error:null}};
 const client={auth:{getUser:async()=>({data:{user:options.anon?null:{id}}})},from:()=>({select:()=>({eq:()=>({single:async()=>({data:{id,status:options.status??"active",custom_fields:options.customFields??{}},error:null})})})}),storage:{from:()=>storage},rpc:async(name,args)=>{calls.push({kind:"rpc",name,args});return {error:options.rpcError??null};}};
 const avatar=load("../src/lib/member-avatar.ts",{});
 const mocks={"@/lib/supabase/server":{createClient:async()=>client},"@/lib/member-avatar":avatar,"next/cache":{revalidatePath:path=>calls.push({kind:"refresh",path})}};
 return {calls,...load("../src/app/profile/avatar-actions.ts",mocks),...load("../src/app/api/member-avatar/route.ts",mocks)};
}
function form(photo) {const data=new FormData();data.set("expected","null");data.set("preset","sun");if(photo)data.set("photo",photo);return data;}
test("avatar upload re-encodes images, strips metadata and saves only its own object path",async()=>{
 const input=await sharp({create:{width:30,height:20,channels:3,background:"red"}}).withExif({IFD0:{Artist:"private"}}).png().toBuffer();
 const f=fixture();const result=await f.saveMyAvatar(form(new File([input],"photo.png",{type:"image/png"})));
 assert.equal(result.ok,true);
 const upload=f.calls.find(c=>c.kind==="upload");assert.ok(upload.path.startsWith(`${id}/`));assert.equal(upload.config.upsert,false);
 const metadata=await sharp(upload.bytes).metadata();assert.equal(metadata.format,"jpeg");assert.equal(metadata.width,512);assert.equal(metadata.height,512);assert.equal(metadata.exif,undefined);
 assert.equal(f.calls.find(c=>c.kind==="rpc").name,"save_my_member_avatar");
});
test("avatar rejects unauthenticated, pending, oversized and non-raster requests",async()=>{
 for(const options of [{anon:true},{status:"new"},{status:"inactive"}]) {const f=fixture(options);assert.equal((await f.saveMyAvatar(form())).ok,false);assert.equal(f.calls.length,0);}
 const f=fixture();assert.equal((await f.saveMyAvatar(form(new File(["<svg xmlns='http://www.w3.org/2000/svg'></svg>"],"bad.png",{type:"image/png"})))).ok,false);assert.equal(f.calls.length,0);
 assert.equal((await f.saveMyAvatar(form(new File([new Uint8Array(1048577)],"large.jpg",{type:"image/jpeg"})))).ok,false);
});
test("avatar conflict cleans only the new upload and does not refresh or remove the saved photo",async()=>{
 const input=await sharp({create:{width:8,height:8,channels:3,background:"blue"}}).jpeg().toBuffer();
 const f=fixture({rpcError:{code:"40001"}});const result=await f.saveMyAvatar(form(new File([input],"a.jpg",{type:"image/jpeg"})));
 assert.equal(result.message,"profileAvatarConflict");assert.equal(f.calls.filter(c=>c.kind==="remove").length,1);assert.equal(f.calls.find(c=>c.kind==="remove").paths[0],f.calls.find(c=>c.kind==="upload").path);assert.equal(f.calls.some(c=>c.kind==="refresh"),false);
});
test("avatar delivery is authenticated, private and never a public redirect",async()=>{
 const path=`${id}/22222222-2222-4222-8222-222222222222.jpg`;
 const request={url:`https://example.test/api/member-avatar?path=${path}`};
 const response=await fixture().GET(request);assert.equal(response.status,200);assert.equal(response.headers.get("Cache-Control"),"private, no-store");assert.equal(response.headers.get("Content-Type"),"image/jpeg");assert.equal(response.headers.get("Location"),null);
 assert.equal((await fixture({anon:true}).GET(request)).status,404);
 assert.equal((await fixture({download:{data:null,error:{message:"denied"}}}).GET(request)).status,404);
 assert.equal((await fixture().GET({url:"https://example.test/api/member-avatar?path=https://external.example/photo.jpg"})).status,404);
});
