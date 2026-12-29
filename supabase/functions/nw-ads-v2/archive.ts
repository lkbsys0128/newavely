// Standalone Preview-only reader. Its operator-validated manifest is bundled privately at
// deployment. No job table, user input path, mail, mutations or archive grants.
import {createClient} from "npm:@supabase/supabase-js@2.106.2";
import {hash,png,uuid} from "./common.ts";
import {prepare} from "./plan.ts";
import {assetPath, type SlideAsset} from "./slide-batch.ts";
const root="https://xghrctxjtjnnhnpqvzav.supabase.co";
const bucket="nw-miri-pv-1227-v3";
const date="2026-12-27", revision=2;
type Entry=Omit<SlideAsset,"label"> & {sheet:number};
type Snapshot={id:string;digest:string;files:Entry[];older:Entry;before:string;after:string};
import privateManifest from "./manifest.json" with { type:"json" };
const snapshot:Snapshot=privateManifest;
const respond=(value:unknown,status=200)=>Response.json(value,{status,headers:{"cache-control":"no-store"}});
const deny=()=>respond({error:"DENIED"},403);
const preview=async (bytes:Uint8Array)=>{
  const {default:codec}=await import("npm:pngjs@7.0.0");
  const {Buffer}=await import("node:buffer");
  const src=codec.PNG.sync.read(Buffer.from(bytes),{checkCRC:true});
  const dst=new codec.PNG({width:480,height:270});
  for(let y=0;y<270;y++)for(let x=0;x<480;x++){
    const i=((4*y+1)*1920+4*x+1)*4,j=(y*480+x)*4;
    for(let k=0;k<3;k++){
      const a=i+k;
      dst.data[j+k]=((src.data[a]+src.data[a+4]+src.data[a+7680]+src.data[a+7684])>>2)&248;
    }
    dst.data[j+3]=255;
  }
  return codec.PNG.sync.write(dst,{colorType:2}).toString("base64");
};
Deno.serve(async req=>{
 try{
  if(Deno.env.get("SUPABASE_URL")!==root || Deno.env.get("ROLE_LAB_ENABLED")==="true"||
     req.method!=="POST"||req.headers.get("x-nw-slides-lane")!=="preview"||
     Number(req.headers.get("content-length"))>1024)return deny();
  const auth=req.headers.get("authorization")??"";
  if(!/^Bearer [A-Za-z0-9_.-]+$/.test(auth))return deny();
  const b=await req.json();
  if(b.date!==date||b.revision!==revision||!["board","files","history","compare"].includes(b.action)||
    (b.action!=="board"&&b.parent!==snapshot.id))return deny();
  const app=createClient(root,Deno.env.get("SUPABASE_ANON_KEY")!,{global:{headers:{Authorization:auth}},auth:{persistSession:false,autoRefreshToken:false}});
  const {data:{user},error}=await app.auth.getUser(auth.slice(7));
  if(error||!user||user.app_metadata?.role_lab||user.email?.startsWith("role-lab-"))return deny();
  const [role,team,week]=await Promise.all([app.rpc("current_member_role"),app.rpc("my_worship_access"),
    app.rpc("read_weekly_announcements",{p_day:date})]);
  if(role.error||!role.data||week.error||!week.data||(!["owner","admin"].includes(role.data)&&
     (team.error||!team.data?.teams?.includes("service"))))return deny();
  const db=createClient(root,Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,{auth:{persistSession:false,autoRefreshToken:false}});
  const current=await db.rpc("read_managed_announcement_snapshot",{p_day:date});
  const w=week.data;
  if(!w.approved||!w.approvedAt||w.revision!==revision||w.day!==date||current.error||
     current.data?.digest!==snapshot.digest||JSON.stringify(w.rows)!==JSON.stringify(current.data.rows))
    return respond({error:"SOURCE"},409);
  const items=prepare(w.rows,snapshot.files.map(f=>f.page));
  if(items.length!==7||snapshot.files.length!==7||!uuid.test(snapshot.id))return deny();
  const asset=(f:Entry)=>{
    const row=items[f.n-1];
    if(!row||row.sheetRow!==f.sheet||!uuid.test(f.copy)||!/^[0-9a-f]{64}$/.test(f.sha)||
      f.bytes<45||f.bytes>5242880)throw Error("FILE");
    const file={...f,label:row.label};
    assetPath(file);
    return file;
  };
  const files=snapshot.files.map(asset);
  if(files.some((f,i)=>f.n!==i+1))return deny();
  const prior=asset(snapshot.older);
  const store=db.storage.from(bucket);
  const check=await db.storage.getBucket(bucket);
  if(check.error||!check.data||check.data.public||check.data.id!==bucket)return deny();
  async function proof(f:SlideAsset){
    const r=await store.download(assetPath(f));
    if(r.error||!r.data||r.data.size!==f.bytes||r.data.type.split(";")[0]!=="image/png")throw Error("FILE");
    const bytes=new Uint8Array(await r.data.arrayBuffer());
    png(bytes);
    if(await hash(bytes)!==f.sha)throw Error("DIGEST");
    return preview(bytes);
  }
  if(b.action==="board"){
    const proofs:Record<number,string>={};
    for(const file of files)proofs[file.n]=await proof(file);
    return respond({id:snapshot.id,stage:"stored",archived:true,files,proofs,
      items:items.map(({number,label,templateNumber})=>({number,label,templateNumber}))});
  }
  const file=files.find(f=>f.n===b.single);
  if(b.action==="files"){
    const paths=(b.single===undefined?files:file?[file]:[]).map(assetPath);
    if(!paths.length)return deny();
    const result=await store.createSignedUrls(paths,120);
    if(result.error||result.data?.length!==paths.length||result.data.some((r,i)=>r.path!==paths[i]||!r.signedUrl))return deny();
    return respond({urls:result.data.map(r=>r.signedUrl)});
  }
  if(!file)return deny();
  const hasPrior=file.n===prior.n;
  if(b.action==="history"){
    const versions=[{id:file.job,page:file.page,created:hasPrior?snapshot.after:snapshot.before,current:true,same:true,occupied:false}];
    if(hasPrior)versions.push({id:prior.job,page:prior.page,created:snapshot.before,current:false,same:false,occupied:false});
    return respond({versions});
  }
  return hasPrior&&b.source===prior.job?respond({previous:await proof(prior)}):deny();
 }catch{return respond({error:"ARCHIVE"},503)}
});
