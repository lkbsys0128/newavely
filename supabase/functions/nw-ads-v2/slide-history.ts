import type { SlideAsset } from "./slide-batch.ts";

type Identity = { number:number; sheetRow:number; label:string; text:string };
type Version = { date:string; version:string; revision:number; sourceId:string; sourceModified:string };
type Job = { id:string; stage:string; copy_id:string|null; created_at:string;
  plan:Version & { rows:(Identity & {templateNumber:number;pageId:string})[]; bundle?:{positions:number[]} };
  records:{n:number;page:number;sheetRow:number;verified:boolean;path:string;sha256:string;bytes:number;width:number;height:number}[] };
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

// Only independently verified renders qualify. A restored selection points
// directly to its source, never to another restore or client-provided path.
export function historicalAsset(job:Job,scope:Version,item:Identity,pages:Record<number,string>):SlideAsset|undefined{
  const p=job.plan;
  if(!job.copy_id||!uuid.test(job.copy_id)||!uuid.test(job.id)||!["stored","failed"].includes(job.stage)||
    p.date!==scope.date||p.version!==scope.version||p.revision!==scope.revision||
    p.sourceId!==scope.sourceId||p.sourceModified!==scope.sourceModified)return;
  const index=p.bundle?p.bundle.positions.indexOf(item.number):item.number-1;
  const row=p.rows[index],slot=index+1;
  if(!row||slot<1||slot>16||row.number!==slot||item.sheetRow!==row.sheetRow||
    item.label!==row.label||item.text!==row.text||!pages[row.templateNumber]||
    row.pageId!==pages[row.templateNumber])return;
  const rec=job.records.find(r=>r.n===slot);
  if(!rec||rec.verified!==true||rec.page!==row.templateNumber||rec.sheetRow!==row.sheetRow||
    rec.width!==1920||rec.height!==1080||!Number.isInteger(rec.bytes)||rec.bytes<45||rec.bytes>5242880||
    !/^[0-9a-f]{64}$/.test(rec.sha256)||rec.path!==job.id+"/"+String(slot).padStart(2,"0")+".png")return;
  return {n:item.number,job:job.id,slot,copy:job.copy_id,page:rec.page,label:row.label,sha:rec.sha256,bytes:rec.bytes};
}

export function restoreSelection(current:SlideAsset[],choices:number[],replacement:SlideAsset){
  const n=replacement.n;
  if(!Number.isInteger(n)||n<1||n>choices.length||current.length!==choices.length||
    current.some((f,i)=>f.n!==i+1||f.page!==choices[i])||
    replacement.label!==current[n-1].label||current.some(f=>f.sha===replacement.sha))throw Error("STALE");
  const next=choices.map((p,i)=>i===n-1?replacement.page:p);
  if(new Set(next).size!==next.length)throw Error("DUPLICATE");
  return {choices:next,carry:current.map(f=>f.n===n?replacement:f)};
}
