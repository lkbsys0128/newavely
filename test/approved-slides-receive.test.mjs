import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {generateKeyPairSync, randomUUID, randomBytes, createCipheriv, publicEncrypt, createHash} from "node:crypto";
import {deflateSync,crc32} from "node:zlib";
import ts from "typescript";
import * as channel from "../supabase/functions/nw-ads-v2/channel.ts";
import * as common from "../supabase/functions/nw-ads-v2/common.ts";

function png(){
  const u32=n=>{const x=Buffer.alloc(4);x.writeUInt32BE(n);return x;};
  function chunk(key,value){
    const b=Buffer.concat([Buffer.from(key),value]);
    return Buffer.concat([u32(value.length),b,u32(crc32(b))]);
  }
  return Buffer.concat([Buffer.from("89504e470d0a1a0a","hex"),
    chunk("IHDR",Buffer.concat([u32(1920),u32(1080),Buffer.from([8,2,0,0,0])])),
    chunk("IDAT",deflateSync(Buffer.alloc(1080*(1+1920*3)))),chunk("IEND",Buffer.alloc(0))]);
}
const endpoint="https://xghrctxjtjnnhnpqvzav.supabase.co";
function worker(job,bytes,redirect){
  let handler;
  const waits=[], uploads=[], requests=[];
  const db={
    from(table){
      assert.equal(table,"nw_slide_jobs_v2");
      let update,matched=true;
      const q={
        select(){return q;},
        update(data){update=data;return q;},
        eq(k,v){matched=matched&&job[k]===v;return q;},
        single(){return q.maybeSingle();},
        maybeSingle(){
          if(!matched)return {data:null,error:true};
          if(update)Object.assign(job,update);
          return {data:structuredClone(job),error:null};
        },
        then(resolve){resolve(q.maybeSingle());}
      };
      return q;
    },
    storage:{
      getBucket:id=>({data:{id,public:false}}),
      from(id){
        assert.equal(id,"nw-slides-preview-v2");
        return {upload:(path,raw,opts)=>{
          assert.equal(opts.upsert,false);
          uploads.push({path,raw:Buffer.from(raw)});
          return {error:null};
        },download:path=>{
          const x=uploads.find(u=>u.path===path);
          return {data:new Blob([x.raw],{type:"image/png"})};
        }};
      }
    }
  };
  const env={NW_SLIDES_ENABLED:"preview",NW_SLIDES_LANE:"preview",SUPABASE_URL:endpoint,
    NW_SLIDES_PV_FROM:"sender@gmail.com",NW_SLIDES_PV_TO:"receiver@gmail.com"};
  const runtime={env:{get:key=>env[key]},serve:fn=>{handler=fn;}};
  const fetch=async(url,opts)=>{
    requests.push(url.host);
    assert.equal(opts.credentials,"omit");assert.equal(opts.redirect,"manual");
    if(url.host==="mcp.miricanvas.com")return new Response(null,{status:302,headers:{location:redirect}});
    if(url.host!=="miricanvas-mcp.s3.ap-northeast-2.amazonaws.com")throw Error("unexpected request");
    return new Response(bytes,{headers:{"content-type":"image/png"}});
  };
  const code=ts.transpileModule(readFileSync("supabase/functions/nw-ads-v2/index.ts","utf8"),
    {compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const modules={"./channel.ts":channel,"./common.ts":common,"npm:@supabase/supabase-js@2.106.2":{createClient:()=>db}};
  // No network or file imports from the worker. Optional thumbnail codec is intentionally absent.
  new Function("exports","require","Deno","EdgeRuntime","fetch",code)({},key=>modules[key]??{},runtime,
    {waitUntil:task=>waits.push(task)},fetch);
  return {requests,uploads,waits,post:payload=>{
    const body=JSON.stringify(payload);
    return handler(new Request(endpoint+"/functions/v1/nw-ads-v2/receive",
      {method:"POST",headers:{"content-length":String(body.length)},body}));
  }};
}

test("sealed one-page callback uses a single authorized redirect, verifies stored bytes and refuses replay",async()=>{
  const bytes=png();
  const {publicKey,privateKey}=generateKeyPairSync("rsa",{modulusLength:2048});
  const iv=randomBytes(12),k=randomBytes(32),a=createCipheriv("aes-256-gcm",k,iv);
  const links=[{n:1,page:40,url:"https://mcp.miricanvas.com/example"}];
  const data=Buffer.concat([a.update(JSON.stringify(links),"utf8"),a.final(),a.getAuthTag()]);
  const ek=publicEncrypt({key:publicKey,oaepHash:"sha256"},k);
  const sealed=[ek,iv,data].map(b=>b.toString("base64")).join(".");
  for(const [redirect,image,ok] of [
    ["https://miricanvas-mcp.s3.ap-northeast-2.amazonaws.com/example",bytes,true],
    ["https://example.invalid/blocked",bytes,false],
    ["https://miricanvas-mcp.s3.ap-northeast-2.amazonaws.com/example",Buffer.alloc(90),false]]){
    const id=randomUUID(),copy=randomUUID(),dispatch=randomUUID();
    const job={id,copy_id:copy,dispatch,lane:"preview",stage:"rendering",created_at:new Date().toISOString(),
      priv:privateKey.export({format:"der",type:"pkcs8"}).toString("base64"),
      plan:{bundle:{carry:[]},rows:[{templateNumber:40,sheetRow:6}]}};
    const w=worker(job,image,redirect),packet={id,copy,dispatch,lane:"preview",sealed};
    for(const patch of [{dispatch:randomUUID()},{lane:"production"},{copy:randomUUID()}])
      assert.equal((await w.post({...packet,...patch})).status,403);
    assert.equal(w.requests.length,0);
    assert.equal((await w.post(packet)).status,202);
    await Promise.all(w.waits);
    assert.equal((await w.post(packet)).status,403);
    assert.equal(job.priv,null);assert.equal(job.dispatch,null);
    assert.equal(job.stage,ok?"stored":"failed");
    assert.equal(w.uploads.length,ok?1:0);
    assert.equal(w.requests.length,redirect.includes("invalid")?1:2);
    if(ok){
      assert.deepEqual(w.uploads[0],{path:id+"/01.png",raw:bytes});
      assert.equal(job.records[0].sha256,createHash("sha256").update(bytes).digest("hex"));
      assert.equal(job.records[0].verified,true);
      assert.equal(job.records[0].page,40);
    }
  }
});
