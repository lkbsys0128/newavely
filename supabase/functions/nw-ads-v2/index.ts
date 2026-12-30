import {build,prepare,sunday} from "./plan.ts";
import {channel} from "./channel.ts";
import {rankDesigns} from "./design-match.ts";
import {historicalAsset,restoreSelection} from "./slide-history.ts";
import {names,pages,sourceId,modified} from "./pages.ts";
import {createClient} from "npm:@supabase/supabase-js@2.106.2";
import {hash,png,uuid} from "./common.ts";
import {assetPath,boardState,collectFiles,planBatch} from "./slide-batch.ts";
import type {Bundle, Intent, StoredRecord, Work} from "./slide-batch.ts";
import {smtp} from "./smtp.ts";

const route=channel(key=>Deno.env.get(key));
const {endpoint,bucket,lane}=route;
const db=createClient(endpoint,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
const reply=(o:unknown,status=200)=>Response.json(o,{status,headers:{"Cache-Control":"no-store"}});
const fail=(code:string,status=400)=>reply({error:code},status);
const hasSender=()=>/^[a-zA-Z0-9]{16}$/.test((Deno.env.get(route.passwordKey)||"").replace(/\s/g,""));
const fresh=(row:{created_at:string})=>Date.now()-Date.parse(row.created_at)<6*3600000;
const encB64=(b:ArrayBuffer)=>btoa(String.fromCharCode(...new Uint8Array(b)));
const decB64=(s:string)=>Uint8Array.from(atob(s),v=>v.charCodeAt(0));
async function unseal(priv:string,s:string){
 const [ek,iv,cipher]=s.split(".");
 const key=await crypto.subtle.importKey("pkcs8",decB64(priv),{name:"RSA-OAEP",hash:"SHA-256"},false,["decrypt"]);
 const symmetric=await crypto.subtle.decrypt({name:"RSA-OAEP"},key,decB64(ek));
 const secret=await crypto.subtle.importKey("raw",symmetric,"AES-GCM",false,["decrypt"]);
 return new TextDecoder("utf-8",{fatal:true}).decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:decB64(iv)},secret,decB64(cipher)));
}
function verifyUrl(raw:string,host:string){
 if(!raw||raw.length>8192||!raw.startsWith("https://"+host+"/")||/[\x00-\x20\\#]/.test(raw))throw Error("URL");
 const u=new URL(raw);
 if(u.protocol!=="https:"||u.host!==host||u.username||u.password||u.port||u.hash)throw Error("URL");
 return u;
}
async function downloadPNG(raw:string){
 const src=verifyUrl(raw,"mcp.miricanvas.com");
 const opts={method:"GET",redirect:"manual" as const,credentials:"omit" as const,headers:{Accept:"image/png"},signal:AbortSignal.timeout(22000)};
 let r=await fetch(src,opts);
 if([301,302,303,307,308].includes(r.status)){
  await r.body?.cancel();
  const dst=verifyUrl(r.headers.get("location")||"","miricanvas-mcp.s3.ap-northeast-2.amazonaws.com");
  r=await fetch(dst,opts);
 }
 const cap=5242880;
 if(r.status!==200||!r.body||r.headers.get("content-type")?.split(";")[0].trim().toLowerCase()!=="image/png"||Number(r.headers.get("content-length"))>cap){await r.body?.cancel();throw Error("DOWNLOAD")}
 const buf=new Uint8Array(cap);let n=0;
 const reader=r.body.getReader();
 for(;;){const {value,done}=await reader.read();if(done)break;if(n+value.length>cap){await reader.cancel();throw Error("LIMIT")}buf.set(value,n);n+=value.length}
 const bytes=buf.slice(0,n);png(bytes);
 return bytes;
}
async function uploadAndCheck(path:string,raw:Uint8Array,n:number){
  const digest=await hash(raw);
  const up=await db.storage.from(bucket).upload(path,raw,{contentType:"image/png",cacheControl:"0",upsert:false});
  if(up.error)return fail("UPLOAD",409);
  const {data,error}=await db.storage.from(bucket).download(path);
  if(error||!data||data.type.split(";")[0]!=="image/png"||data.size!==raw.byteLength||await hash(new Uint8Array(await data.arrayBuffer()))!==digest)return fail("VERIFY",502);
  const record={n,path,bytes:raw.length,sha256:digest};
  return record;
}
declare const EdgeRuntime:{waitUntil(p:Promise<unknown>):void};

const batchTable="nw_slide_jobs_v2";
const summary="id,stage,plan,records,detail,copy_id,created_at,finished_at,fingerprint";
const pathFor=(id:string,i:number)=>id+"/"+String(i+1).padStart(2,"0")+".png";
async function sendOnly(id:string){
 let stage="sent",detail:string|null=null;
 try{await smtp(route,id)}catch(e){stage="uncertain";detail=e instanceof Error&&e.message==="AUTH"?"AUTH":"CHECK_MAIL"}
 await db.from(batchTable).update({stage,detail}).eq("id",id).eq("stage","queued");
}
type Input={date:string;revision:number;action:string;choices?:number[];parent?:string|null;
  single?:number;intent?:Intent;source?:string};
type Week={day:string;revision:number;rows:Parameters<typeof prepare>[0]};
type Saved=Work & {created_at:string;plan:{bundle:Bundle & {restoredFrom?:string}}};
type Packet={id:string;copy:string;dispatch:string;lane:string;sealed:string};
type Pending={id:string;priv:string;plan:{rows:Work["plan"]["rows"];bundle:Bundle}};
async function workspace(b:Input,w:Week,version:string,user:string){
 const date=w.day;
 const current=await db.from(batchTable).select(summary).eq("lane",lane).eq("service_day",date).eq("plan->>version",version).eq("plan->>revision",String(w.revision))
    .order("created_at",{ascending:false}).limit(1).maybeSingle();
 if(current.error)return fail("DB",503);
 const job=current.data as Saved|null;
 const id=job?.id??null;
 const choices:number[]|undefined=job?.plan.bundle?.choices;
 let items;
 try{items=prepare(w.rows,choices)}catch{return fail("REVIEW",409)}
 const files=job?collectFiles(job,items):[];
 const stage=boardState(job?.stage,job?fresh(job):false,files.length,items.length);
 const state={id,stage,previewInitialSingle:lane==="preview"&&!job,restored:job?.plan.bundle?.restoredFrom?job.plan.bundle.positions[0]:undefined,items:items.map(({number,label,templateNumber,flagged,text})=>({number,label,templateNumber,flagged,symbols:[...new Set((label+text).match(/[·•※–—…ㆍ★☆→〈〉“”‘’]/gu)??[])].join("")})),
    files,templates:names,working:job?.plan.bundle?.positions??items.map(i=>i.number)};
 if(b.action==="tick")return reply({id,stage});
 if(b.action==="board"){
   const proofs:Record<string,string>={};
   const ids=Array.from(new Set(files.map(f=>f.job)));
   if(ids.length){
     const q=await db.from(batchTable).select("id,proofs").in("id",ids).eq("lane",lane).eq("service_day",date).eq("plan->>version",version).eq("plan->>revision",String(w.revision));
     for(const f of files){
       const value=q.data?.find(o=>o.id===f.job)?.proofs?.[f.slot-1];
       if(typeof value==="string"&&value.startsWith("iVBORw0KGgo")&&value.length<600000)proofs[f.n]=value;
     }
   }
   return reply({...state,proofs});
 }
 if(b.parent!==id)return fail("SOURCE",409);
 if(["history","compare","restore"].includes(b.action)){
   if(!id||!choices||typeof b.single!=="number"||!Number.isInteger(b.single)||b.single<1||b.single>items.length||
      stage!=="stored"||files.length!==items.length)return fail("SOURCE",409);
   const n=b.single,item=items[n-1];
   const scope={date,version,revision:w.revision,sourceId,sourceModified:modified};
   const q=db.from(batchTable).select("id,created_at,copy_id,stage,plan,records")
      .eq("lane",lane).eq("service_day",date).eq("plan->>version",version).eq("plan->>revision",String(w.revision))
      .in("stage",["stored","failed"]).not("copy_id","is",null);
   if(b.action==="history"){
     const past=await q.order("created_at",{ascending:false}).limit(32);
     if(past.error)return fail("DB",503);
     const versions=(past.data??[]).flatMap(j=>{
       const a=historicalAsset(j,scope,item,pages);
       if(!a||!names[a.page])return [];
       return [{id:j.id,page:a.page,created:j.created_at,current:files[n-1].job===j.id,
         same:files.some(f=>f.sha===a.sha),occupied:files.some(f=>f.n!==n&&f.page===a.page)}];
     });
     return reply({versions});
   }
   if(typeof b.source!=="string"||!uuid.test(b.source))return fail("REVIEW");
   const past=await q.eq("id",b.source).maybeSingle();
   if(past.error||!past.data)return fail("SOURCE",409);
   const old=historicalAsset(past.data,scope,item,pages);
   if(!old||!names[old.page]||files[n-1].job===old.job)return fail("REVIEW",409);
   const check=await db.storage.getBucket(bucket);
   if(check.error||!check.data||check.data.public)return fail("BUCKET",503);
   const file=await db.storage.from(bucket).download(assetPath(old));
   if(file.error||!file.data||file.data.size!==old.bytes||file.data.type.split(";")[0]!=="image/png")return fail("FILES",409);
   const raw=new Uint8Array(await file.data.arrayBuffer());
   png(raw);
   if(await hash(raw)!==old.sha)return fail("FILES",409);
   if(b.action==="compare"){
     const proof=await batchProof(raw);
     if(!proof)return fail("FILES",409);
     return reply({previous:proof});
   }
   let restored;
   try{
     const picked=restoreSelection(files,choices,old);
     const full=build(date,w.revision,version,w.rows,picked.choices);
     restored={...full,rows:[{...full.rows[n-1],number:1}],
       bundle:{...picked,parent:id,positions:[n],restoredFrom:old.job}};
   }catch{return fail("REVIEW",409)}
   // Same parent fingerprint as submit: only one simultaneous edit can win.
   // Terminal, reference-only record. Never enqueue, dispatch or overwrite a PNG.
   const fingerprint=await hash(JSON.stringify(["board-v2",lane,date,w.revision,version,id]));
   const saved=await db.from(batchTable).insert({lane,plan:restored,requested_by:user,service_day:date,
     fingerprint,stage:"stored",finished_at:new Date().toISOString(),pub:"",priv:null,dispatch:null})
     .select("id").single();
   if(saved.error)return fail(saved.error.message==="LIMIT"?"LIMIT":saved.error.message==="ACCESS"?"ACCESS":"SOURCE",409);
   return reply({id:saved.data.id,stage:"stored"});
 }
 if(b.action==="catalog"){
   const past=await db.from(batchTable).select("rows:plan->rows")
     .eq("lane",lane).eq("service_day",date).eq("plan->>version",version).eq("plan->>revision",String(w.revision)).eq("stage","stored")
     .order("created_at",{ascending:false}).limit(8);
   if(past.error)return fail("DB",503);
   const ranked=items.map(item=>{
     if(item.flagged)return [];
     const recent=(past.data??[]).flatMap(({rows})=>Array.isArray(rows)?
       rows.flatMap(r=>r && typeof r==="object" && !Array.isArray(r) &&
         r.sheetRow===item.sheetRow && typeof r.templateNumber==="number" &&
         Number.isInteger(r.templateNumber)?[r.templateNumber]:[]):[]);
     return rankDesigns(item,recent);
   });
   // Template artwork stays in the private bucket, outside Git.
   const store=db.storage.from(bucket);
   const check=await db.storage.getBucket(bucket);
   if(check.error||!check.data||check.data.public)return fail("BUCKET",503);
   const catalog=await store.download("catalog/templates.json");
   if(catalog.error||!catalog.data||catalog.data.size>500000)return fail("CATALOG",503);
   const bytes=new Uint8Array(await catalog.data.arrayBuffer());
   if(await hash(bytes)!==Deno.env.get("NW_SLIDES_CATALOG_SHA256"))return fail("CATALOG",503);
   const thumbs=JSON.parse(new TextDecoder().decode(bytes));
   if(!Object.keys(names).every(k=>typeof thumbs[k]==="string"&&/^[/]9j[/][a-zA-Z0-9+/=]+$/.test(thumbs[k]))||
      Object.keys(thumbs).length!==Object.keys(names).length)return fail("CATALOG",503);
   return reply({thumbs,ranked});
 }
 if(b.action==="files"){
   const wanted=b.single===undefined?files:files.filter(f=>f.n===b.single);
   if(!wanted.length||wanted.length!==(b.single===undefined?items.length:1))return fail("MISSING",409);
   const check=await db.storage.getBucket(bucket);
   if(!check.data||check.data.public)return fail("BUCKET",503);
   const paths=wanted.map(assetPath);
   const signed=await db.storage.from(bucket).createSignedUrls(paths,180);
   if(signed.error||signed.data?.length!==paths.length||signed.data.some((o,i)=>o.path!==paths[i]||!o.signedUrl))return fail("FILES",503);
   return reply({urls:signed.data.map(o=>o.signedUrl)});
 }
 if(b.action!=="submit"||!b.intent||!Array.isArray(b.choices))return fail("REVIEW");
 if(stage==="active"||stage==="uncertain")return fail("BUSY",409);
 let plan;
 try{
   const full=build(date,w.revision,version,w.rows,b.choices);
   const {positions,carry}=planBatch(b.intent,b.choices,choices??null,files,b.single,lane==="preview");
   plan={...full,bundle:{parent:id,positions,carry,choices:b.choices},
     rows:positions.map((n,i)=>({...full.rows[n-1],number:i+1}))};
 }catch{return fail("REVIEW",409)}
 const fingerprint=await hash(JSON.stringify(["board-v2",lane,date,w.revision,version,id]));
 if(!hasSender())return fail("SETUP",503);
 const ready=await db.rpc("nw_slides_v2_transport_ready",{p_lane:lane,p_transport:route.transport});
 if(ready.error||ready.data!==true)return fail("SETUP",503);
 const bucketCheck=await db.storage.getBucket(bucket);if(!bucketCheck.data||bucketCheck.data.public)return fail("BUCKET",503);
 const pair=await crypto.subtle.generateKey({name:"RSA-OAEP",hash:"SHA-256",modulusLength:2048,publicExponent:new Uint8Array([1,0,1])},true,["encrypt","decrypt"]);
 const pub=encB64(await crypto.subtle.exportKey("spki",pair.publicKey)),priv=encB64(await crypto.subtle.exportKey("pkcs8",pair.privateKey));
 const insert=await db.from(batchTable).insert({lane,plan,requested_by:user,service_day:date,fingerprint,pub,priv}).select("id").single();
 if(insert.error){
   const msg=insert.error.message;
   return fail(msg==="LIMIT"?"LIMIT":msg==="ACCESS"?"ACCESS":"SOURCE",409);
 }
 // Queue mode reserves mail only after the durable runner actually starts.
 if(route.transport==="http")EdgeRuntime.waitUntil(sendOnly(insert.data.id));
 return reply({id:insert.data.id,stage:"active"},202);
}

async function ui(b:Input,auth:string){
 const date=b.date;
 if(typeof date!=="string"||!sunday(date))return fail("DATE");
 if(!/^Bearer [A-Za-z0-9_.-]+$/.test(auth))return fail("AUTH",401);
 const app=createClient(endpoint,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
 const {data:{user},error}=await app.auth.getUser(auth.slice(7));
 if(error||!user||user.app_metadata?.role_lab||user.email?.startsWith("role-lab-"))return fail("ACCESS",403);
 const [role,access,week]=await Promise.all([app.rpc("current_member_role"),app.rpc("my_worship_access"),app.rpc("read_weekly_announcements",{p_day:date})]);
 if(role.error||!role.data||week.error||!week.data||(!["owner","admin"].includes(role.data)&&!access.data?.teams?.includes("service")))return fail("ACCESS",403);
 const w=week.data;
 if(!Number.isInteger(b.revision)||b.revision<1||!w.approved||w.day!==date||!w.approvedAt||w.revision!==b.revision)return fail("SOURCE",409);
 const source=await db.rpc("read_managed_announcement_snapshot",{p_day:date});
 if(source.error||!source.data?.digest||JSON.stringify(w.rows)!==JSON.stringify(source.data.rows))return fail("SOURCE",409);
 const version=source.data.digest;
 if(["history","compare","restore"].includes(b.action)||b.action==="catalog"||b.action==="board"||b.action==="tick"||b.action==="files"||b.action==="submit")return workspace(b,w,version,user.id);
 return fail("ACTION");
}

async function batchProof(bytes:Uint8Array){
 try{
  const {default:codec}=await import("npm:pngjs@7.0.0");
  const {Buffer}=await import("node:buffer");
  const p=codec.PNG.sync.read(Buffer.from(bytes),{checkCRC:true});
  const w=480,h=270,out=new codec.PNG({width:w,height:h});
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   const j=(y*w+x)*4,i=((y*4+1)*1920+x*4+1)*4;
   for(let k=0;k<3;k++){const a=i+k;out.data[j+k]=((p.data[a]+p.data[a+4]+p.data[a+7680]+p.data[a+7684])>>2)&248}
   out.data[j+3]=255;
  }
  return codec.PNG.sync.write(out,{colorType:2,deflateLevel:2}).toString("base64");
 }catch{return null}
}
async function saveFiles(job:Pending,sealed:string){
 const id=job.id,records:StoredRecord[]=[],proofs:(string|null)[]=[];
 let detail="PACKET";
 try{
   const links=JSON.parse(await unseal(job.priv,sealed));
   const rows=job.plan.rows;
   if(!Array.isArray(links)||links.length!==rows.length||new Set(links.map(x=>x.url)).size!==rows.length||
     links.some((x,i)=>x.n!==i+1||x.page!==rows[i].templateNumber||typeof x.url!=="string"))throw Error("ORDER");
   if(!job.plan.bundle)throw Error("PLAN");
   for(const link of links)verifyUrl(link.url,"mcp.miricanvas.com");
   {
     const check=await db.storage.getBucket(bucket);
     if(check.error||!check.data||check.data.public||check.data.id!==bucket)throw Error("BUCKET");
     const seen=new Set(job.plan.bundle.carry.map(f=>f.sha));
     const missed:number[]=[];
     for(let i=0;i<rows.length;i++){
       let image:Uint8Array;
       try{
         image=await downloadPNG(links[i].url);
         const digest=await hash(image);
         if(seen.has(digest))throw Error("DUPLICATE");
         const rec=await uploadAndCheck(pathFor(id,i),image,i+1);
         if(rec instanceof Response)throw Error("STORE");
         seen.add(digest);
         records.push({...rec,verified:true,width:1920,height:1080,page:links[i].page,sheetRow:rows[i].sheetRow});
       }catch{missed.push(i+1);continue}
       detail="QUEUE";
       if((await db.from(batchTable).update({records}).eq("id",id).eq("stage","saving").select("id").single()).error)throw Error("QUEUE");
       proofs[i]=await batchProof(image);
     }
     const done=await db.from(batchTable).update({records,proofs,stage:missed.length?"failed":"stored",
       detail:missed.length?"MISSING_"+missed.join("_"):null,finished_at:new Date().toISOString()}).eq("id",id).eq("stage","saving");
     if(done.error)throw Error("QUEUE");
     return;
   }
 }catch{}
 await db.from(batchTable).update({stage:"failed",detail,records}).eq("id",id).eq("stage","saving");
}
async function receiveWeekly(b:Packet){
 if(typeof b.id!=="string"||typeof b.copy!=="string"||typeof b.dispatch!=="string"||b.lane!==lane||!uuid.test(b.id)||!uuid.test(b.copy)||!uuid.test(b.dispatch)||typeof b.sealed!=="string"||b.sealed.length>98000||b.sealed.split(".").length!==3)return fail("ACCESS",403);
 const r=await db.from(batchTable).select("id,copy_id,priv,dispatch,created_at,plan").eq("id",b.id).eq("lane",lane).eq("stage","rendering").maybeSingle();
 const job=r.data;
 if(!job||!fresh(job)||!job.plan?.rows?.length||job.copy_id!==b.copy||job.dispatch!==b.dispatch||!job.priv)return fail("ACCESS",403);
 const lock=await db.from(batchTable).update({stage:"saving",priv:null,dispatch:null}).eq("id",job.id).eq("stage","rendering").select("id").single();
 if(lock.error||!lock.data)return fail("BUSY",409);
 EdgeRuntime.waitUntil(saveFiles(job,b.sealed));
 return reply({accepted:true},202);
}

// The gateway checks the signed anon JWT. The independent random worker secret
// authorizes only this fixed endpoint; it is never stored in workflow history.
async function queueStep(req:Request){
 if(route.transport!=="queue")return fail("DENIED",403);
 const expected=Deno.env.get("NW_SLIDES_QUEUE_WORKER_SECRET")??"";
 const supplied=req.headers.get("x-nw-slides-worker")??"";
 if(!/^[a-f0-9]{64}$/.test(expected)||!/^[a-f0-9]{64}$/.test(supplied))return fail("DENIED",403);
 let diff=0;
 for(let i=0;i<64;i++)diff|=expected.charCodeAt(i)^supplied.charCodeAt(i);
 if(diff!==0)return fail("DENIED",403);
 const b=await req.json();
 if(!b||Object.keys(b).length!==2||b.lane!==lane||typeof b.id!=="string"||!uuid.test(b.id))return fail("DENIED",403);
 const r=await db.rpc("nw_slides_v2_queue_step",{p_lane:lane,p_job:b.id});
 if(r.error||!r.data)return fail("QUEUE",503);
 const result=r.data;
 if(result.status==="send"){
   EdgeRuntime.waitUntil(sendOnly(b.id));
   return reply({status:"wait"},202);
 }
 if(result.status==="save"){
   const job=result.job as Pending;
   if(job?.id!==b.id||!job.priv||!job.plan?.rows?.length||typeof result.sealed!=="string")return fail("QUEUE",503);
   EdgeRuntime.waitUntil(saveFiles(job,result.sealed));
   return reply({status:"wait"},202);
 }
 if(["wait","stored","failed","stop"].includes(result.status))return reply({status:result.status});
 return fail("QUEUE",503);
}

Deno.serve(async req=>{
 try{
 if(Deno.env.get("SUPABASE_URL")!==endpoint||req.method!=="POST")return fail("DENIED",403);
 const size=Number(req.headers.get("content-length"));
 if(!Number.isInteger(size)||size<1||size>105000)return fail("SIZE",413);
 const op=new URL(req.url).pathname.split("/").pop();
 if(op==="receive"&&route.transport==="http")return await receiveWeekly(await req.json());
 if(op==="queue-step")return await queueStep(req);
 if(op==="ui" && req.headers.get("x-nw-slides-lane")===lane &&
    (req.headers.get("x-nw-slides-transport")??"http")===route.transport){
 return await ui(await req.json(),req.headers.get("authorization")||"");
 }
 return fail("DENIED",403);
 }catch{return fail("ERROR",503)}
});
