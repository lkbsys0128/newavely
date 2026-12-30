// Shared with the Preview worker. The public sequence number is not the local
// page index in a partial render. Only the worker supplies validated source files.
export type SlideAsset = {
  n: number; job: string; slot: number; page: number; copy: string;
  bytes: number; sha: string; label: string;
};
export type SheetRow = { number:number; templateNumber:number; label:string; sheetRow:number };
export type StoredRecord = {
  n:number; path:string; verified:boolean; width:number; height:number;
  page:number; sheetRow:number; bytes:number; sha256:string;
};
export type Bundle = { parent:string|null; choices:number[]; positions:number[]; carry:SlideAsset[] };
export type Work = {
  id:string; copy_id:string|null; stage:string; records:StoredRecord[];
  plan:{rows:SheetRow[]; bundle?:Bundle};
};
const idPattern=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export function assetPath(file:SlideAsset) {
  if(!idPattern.test(file.job) || !Number.isInteger(file.slot) || file.slot<1 || file.slot>16) throw Error("FILE");
  return file.job+"/"+String(file.slot).padStart(2,"0")+".png";
}
export function collectFiles(job:Work, rows:SheetRow[]) {
  const bundle=job.plan.bundle;
  const files=new Map<number,SlideAsset>();
  function accept(f:SlideAsset) {
    const row=rows[f.n-1];
    if(!row || row.label!==f.label || row.templateNumber!==f.page || files.has(f.n) ||
       !idPattern.test(f.copy) || !/^[a-f0-9]{64}$/.test(f.sha) ||
       !Number.isInteger(f.bytes) || f.bytes<45 || f.bytes>5242880) throw Error("FILE");
    assetPath(f);
    files.set(f.n,f);
  }
  for(const f of bundle?.carry??[]) accept(f);
  if(job.stage==="stored"||job.stage==="failed"){
    for(const rec of job.records){
      const local=job.plan.rows[rec.n-1];
      const n=bundle?bundle.positions[rec.n-1]:rec.n;
      const row=rows[n-1];
      if(!job.copy_id||!local||!row||local.number!==rec.n||row.sheetRow!==local.sheetRow||
         rec.sheetRow!==row.sheetRow||local.templateNumber!==rec.page||local.label!==row.label||
         !rec.verified||rec.width!==1920||rec.height!==1080) continue;
      const f={n,slot:rec.n,job:job.id,copy:job.copy_id,page:rec.page,bytes:rec.bytes,sha:rec.sha256,label:row.label};
      if(rec.path===assetPath(f)) accept(f);
    }
  }
  return Array.from(files.values()).sort((a,b)=>a.n-b.n);
}
export type Intent = "start"|"change"|"retry"|"render";
export function planBatch(
  intent:Intent, choices:number[], previous:number[]|null, files:SlideAsset[], single?:number, allowInitialSingle=false
){
  if(choices.length<1||choices.length>16||choices.some(n=>!Number.isInteger(n)||n<1)||
     new Set(choices).size!==choices.length) throw Error("REVIEW");
  const all=choices.map((_,i)=>i+1);
  if(!previous){
    if(intent!=="start"||files.length) throw Error("SOURCE");
    if(single!==undefined){
      if(!allowInitialSingle||!Number.isInteger(single)||!all.includes(single)) throw Error("REVIEW");
      return {positions:[single],carry:[] as SlideAsset[]};
    }
    return {positions:all,carry:[] as SlideAsset[]};
  }
  if(choices.length!==previous.length||intent==="start") throw Error("SOURCE");
  const changed=all.filter(n=>choices[n-1]!==previous[n-1]);
  const missing=all.filter(n=>!files.some(f=>f.n===n));
  let positions:number[];
  if(intent==="retry"){
    if(changed.length) throw Error("REVIEW");
    positions=missing;
  } else if(intent==="change"){
    if(!changed.length) throw Error("EMPTY");
    positions=changed;
  } else if(intent==="render" && single && all.includes(single)&&!changed.length&&!missing.includes(single)){
    positions=[single];
  } else throw Error("REVIEW");
  if(!positions.length) throw Error("EMPTY");
  return {positions,carry:files.filter(f=>!positions.includes(f.n))};
}

export function boardState(stage:string|undefined, fresh:boolean, count:number,total:number){
  if(!stage)return "empty";
  if(stage==="stored"||stage==="failed")return total===count?"stored":"failed";
  if(!fresh)return "expired";
  return stage==="uncertain"?"uncertain":"active";
}
