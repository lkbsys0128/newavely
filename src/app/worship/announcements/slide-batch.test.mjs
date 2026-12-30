import test from "node:test";
import assert from "node:assert/strict";
import { collectFiles, planBatch, assetPath, boardState } from "./slide-batch.ts";

const jobId="88888888-0000-4000-a000-000000000001";
const newer="88888888-0000-4000-a000-000000000002";
const choices=[1,2,8,27,3,5,16];
const rows=choices.map((templateNumber,i)=>({templateNumber,number:i+1,sheetRow:i+1,label:"주일 "+(i+1)}));
const job={id:jobId,copy_id:newer,stage:"stored",plan:{rows},records:rows.map(r=>({
  n:r.number,page:r.templateNumber,sheetRow:r.sheetRow,bytes:200,verified:true,width:1920,height:1080,
  sha256:String(r.number).repeat(64),path:jobId+"/0"+r.number+".png"
}))};
const files=collectFiles(job,rows);
test("accept verified originals only and retain display order",()=>{
  assert.equal(files.length,7);
  const bad=structuredClone(job);
  bad.records[1].path=newer+"/02.png";
  bad.records[3].height=720;
  bad.records[5].verified=false;
  assert.deepEqual(collectFiles(bad,rows).map(f=>f.n),[1,3,5,7]);
});
test("change one template and merge a partial job into the original order",()=>{
  const next=choices.with(5,40);
  const updated=rows.with(5,{...rows[5],templateNumber:40});
  const bundle=planBatch("change",next,choices,files);
  assert.deepEqual(bundle.positions,[6]);
  const partial={...job,id:newer,plan:{rows:[{...updated[5],number:1}],bundle},
    records:[{...job.records[5],page:40,path:newer+"/01.png",n:1}]};
  const merged=collectFiles(partial,updated);
  assert.deepEqual(merged.map(f=>f.page),next);
  assert.equal(assetPath(merged[5]),newer+"/01.png");
  assert.equal(assetPath(merged[6]),jobId+"/07.png");
  assert.equal(assetPath(files[5]),jobId+"/06.png");
});
test("retain successes and retry only missing positions, including nonconsecutive failures",()=>{
  const partial={...job,stage:"failed",records:job.records.filter(f=>![2,6].includes(f.n))};
  const saved=collectFiles(partial,rows);
  const retry=planBatch("retry",choices,choices,saved);
  assert.deepEqual(retry.positions,[2,6]);
  assert.equal(retry.carry.length,5);
  const sub={...job,id:newer,stage:"failed",plan:{bundle:retry,rows:retry.positions.map((n,i)=>({...rows[n-1],number:i+1}))},
    records:[{...job.records[5],n:2,path:newer+"/02.png"}]};
  assert.deepEqual(planBatch("retry",choices,choices,collectFiles(sub,rows)).positions,[2]);
});
test("block unchanged submissions, duplicate templates, and retries of a complete batch",()=>{
  for(const intent of ["start","change","retry"])assert.throws(()=>planBatch(intent,choices,choices,files));
  assert.throws(()=>planBatch("start",[1,1],null,[]));
  assert.throws(()=>planBatch("render",choices,choices,files,8));
  assert.deepEqual(planBatch("render",choices,choices,files,4).positions,[4]);
  assert.equal(boardState("uncertain",true,0,7),"uncertain");
  assert.equal(boardState("saving",false,0,7),"expired");
  assert.equal(boardState("stored",true,6,7),"failed");
});


test("first Preview job may explicitly render one slide; ordinary and production start stay full",()=>{
  assert.deepEqual(planBatch("start",choices,null,[]).positions,[1,2,3,4,5,6,7]);
  assert.throws(()=>planBatch("start",choices,null,[],1));
  assert.throws(()=>planBatch("start",choices,null,[],1,false));
  for(const invalid of [0,8,1.5,NaN])assert.throws(()=>planBatch("start",choices,null,[],invalid,true));
  const selected=planBatch("start",choices,null,[],3,true);
  assert.deepEqual(selected,{positions:[3],carry:[]});
  const first={...job,plan:{rows:[{...rows[2],number:1}],bundle:selected},records:[{...job.records[2],n:1,path:jobId+"/01.png"}]};
  const kept=collectFiles(first,rows);
  assert.deepEqual(kept.map(f=>f.n),[3]);
  assert.deepEqual(planBatch("retry",choices,choices,kept).positions,[1,2,4,5,6,7]);
  assert.throws(()=>planBatch("start",choices,choices,kept,1,true));
});
