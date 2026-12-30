import test from "node:test";
import assert from "node:assert/strict";
import { inspectProof } from "./slide-quality.ts";
import { historicalAsset,restoreSelection } from "./slide-history.ts";
import { collectFiles,planBatch } from "./slide-batch.ts";

const scope={date:"2026-12-27",revision:2,version:"a".repeat(64),sourceId:"source",sourceModified:"locked"};
const item={number:2,sheetRow:3,label:"MT",text:"a · b"};
const pages={5:"page-five",40:"page-forty"};
const jobId="11111111-1111-4111-8111-111111111111";
const copy="22222222-2222-4222-8222-222222222222";
const job={id:jobId,stage:"stored",copy_id:copy,created_at:"2026-12-28",
  plan:{...scope,bundle:{positions:[2]},rows:[{...item,number:1,templateNumber:5,pageId:pages[5]}]},
  records:[{n:1,sheetRow:3,page:5,width:1920,height:1080,verified:true,bytes:100,sha256:"b".repeat(64),path:jobId+"/01.png"}]};
const prev=historicalAsset(job,scope,item,pages);
const current=[{...prev,job:copy,label:"예배",n:1,page:1,sha:"c".repeat(64)},
  {...prev,job:copy,page:40,sha:"d".repeat(64)}];
test("restore a single earlier render into the original service order without new file paths",()=>{
  assert.equal(prev.n,2);assert.equal(prev.slot,1);
  const picked=restoreSelection(current,[1,40],prev);
  assert.deepEqual(picked.choices,[1,5]);
  assert.deepEqual(current.map(x=>x.page),[1,40]);
  const restored={stage:"stored",copy_id:null,records:[],plan:{rows:job.plan.rows,bundle:{...picked,positions:[2]}}};
  const merged=collectFiles(restored,[{label:"예배",templateNumber:1},{label:"MT",templateNumber:5}]);
  assert.deepEqual(merged,[current[0],prev]);
  assert.deepEqual(restoreSelection(merged,picked.choices,current[1]).carry,current);
  assert.deepEqual(planBatch("render",picked.choices,picked.choices,merged,2).carry,[current[0]]);
});
test("reject stale week, revision, content, identity, path, size or verification",()=>{
  for(const override of [{date:"2027-01-03"},{revision:3},{version:"new"},{sourceId:"other"},{sourceModified:"new"}])
    assert.equal(historicalAsset(job,{...scope,...override},item,pages),undefined);
  for(const override of [{number:1},{sheetRow:5},{label:"other"},{text:"edited"}])
    assert.equal(historicalAsset(job,scope,{...item,...override},pages),undefined);
  for(const override of [{verified:false},{path:jobId+"/02.png"},{page:8},{height:720},{bytes:0},{sha256:"bad"}])
    assert.equal(historicalAsset({...job,records:[{...job.records[0],...override}]},scope,item,pages),undefined);
  assert.equal(historicalAsset(job,scope,item,{5:"other"}),undefined);
  for(const alt of [current[1],{...prev,page:1},{...prev,n:4}])assert.throws(()=>restoreSelection(current,[1,40],alt));
});
function fixture({left=80,height=12,gap=0,fg=255}={}){
  const pixels=new Uint8ClampedArray(480*270*4);
  for(let i=0;i<18;i++)for(let y=70;y<70+height;y++)for(let dx=0;dx<3;dx++){
    const j=(480*y+left+i*7+(i>8?gap:0)+dx)*4;
    pixels.fill(fg,j,j+3);pixels[j+3]=255;
  }
  return pixels;
}
const check=(opts,symbols="")=>inspectProof(fixture(opts),480,270,symbols);
test("image check distinguishes risky gaps, unreadable strokes, borders and no evidence",()=>{
  assert.deepEqual(check({}),[]);
  assert.deepEqual(check({},"·"),["symbols"]);
  assert.ok(check({gap:14},"·").includes("gap"));
  assert.ok(check({left:0}).includes("edge"));
  assert.ok(check({height:5}).includes("small"));
  assert.ok(check({fg:73}).includes("contrast"));
  assert.deepEqual(check({fg:0}),["unknown"]);
  assert.deepEqual(inspectProof(new Uint8ClampedArray(),0,0,""),["unknown"]);
});

function edgeBand(top,height,runs,invert=false){
  const data=new Uint8ClampedArray(480*270*4);
  for(const [x,width,depth] of runs){
    for(let y=top+height-depth;y<top+height;y++)
      data.fill(255,4*(y*480+x),4*(y*480+x+width));
  }
  if(invert)for(let i=0;i<data.length;i++)data[i]=255-data[i];
  return inspectProof(data,480,270,"");
}

test("a decorative border or a few strong outlines do not imply clipped lettering",()=>{
  const center=Array.from({length:15},(_,i)=>[43+i*7,3,14]);
  const fringe=[[0,4,2],[20,4,2]];
  assert.ok(!edgeBand(80,14,[...fringe,...center]).includes("edge"));
  const scenery=[1,2,1,10,15,11,15,7,1,2].map((d,i)=>[220+i*9,3,d]);
  assert.ok(!edgeBand(255,15,scenery,true).includes("edge"));
  const illustration=[[337,1,4],[348,6,3],[370,22,4],[401,1,1],[410,3,1],[416,3,4]];
  assert.ok(!edgeBand(266,4,illustration).includes("edge"));
});

test("repeated text strokes near all four edges remain flagged in either polarity",()=>{
  for(const invert of [false,true]){
    for(const [left,top,height] of [[0,70,12],[358,70,12],[80,0,12],[80,266,4]]){
      const text=Array.from({length:18},(_,i)=>[left+i*7,3,height]);
      assert.ok(edgeBand(top,height,text,invert).includes("edge"),JSON.stringify({left,top,height,invert}));
    }
  }
});

test("thin joins between strokes of small glyphs still allow a clipping warning",()=>{
  const runs=[];
  for(const x of [70,105,140]){
    runs.push([x,24,2]);
    for(let i=0;i<4;i++)runs.push([x+i*6,3,10]);
  }
  assert.ok(edgeBand(0,10,runs).includes("edge"));
  assert.ok(!edgeBand(100,10,runs).includes("edge"));
});
