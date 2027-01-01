import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const root = "src/app/worship/announcements/";
const load = appModuleLoader();
const { catalog, artKey, getArt } = load(root+"art-catalog.ts");
const { layout } = load(root+"slide-design.ts");
const { initialFrame, validFrame } = load(root+"free-layout.ts");
const { projectFile, readProject } = load(root+"studio-project.ts");
const { workingFile, openWorkingFile } = load(root+"slide-reconcile.ts");
const { validPlan, applyPosters } = load("src/lib/poster-plan.ts");
const day = "2027-01-03";
const seed = { phase:"start", title:"겨울 수련회", body:"예배 후 신청", url:"", posterDay:day,
  theme:"trip", composition:"print", checked:false, review:false };
const sample = {...seed, artId:54, checked:true};
const ctx = { measureText(s) {
  const size = parseFloat(this.font.match(/([0-9.]+)px/)[1]);
  const width = s.length * size * .79;
  return {width,actualBoundingBoxLeft:0,actualBoundingBoxRight:width,
    actualBoundingBoxAscent:size*.77,actualBoundingBoxDescent:size*.16};
} };

test("150 stable IDs with 84 remasters, 16 originals and 50 abstract covers",()=>{
  assert.equal(catalog.length,150);
  const keys = new Set();
  let bytes = 0;
  for (const [i,art] of catalog.entries()) {
    assert.equal(art.id,i+1);
    assert.equal(getArt(i+1),art);
    const key = artKey(art);
    keys.add(key);
    if (i===99) { assert.equal(key,undefined); continue; }
    const file = readFileSync("public/newave/slides/"+key+".webp");
    assert.equal(file.toString("ascii",8,12),"WEBP");
    if(i<84 || i>=100) bytes += file.length;
  }
  assert.equal(keys.size,150);
  assert(bytes<4500000);
  let sheets=0;
  for(let page=0;page<9;page++) {
    const file = readFileSync("public/newave/slides/collection/sheet-"+page+".webp");
    assert.equal(file.toString("ascii",8,12),"WEBP");
    assert(file.length<64000);
    sheets+=file.length;
  }
  assert(sheets<420000);
  for(let page=0;page<5;page++) {
    const file=readFileSync("public/newave/slides/collection/covers-"+page+".webp");
    assert.equal(file.toString("ascii",8,12),"WEBP");
    assert(file.length<80000);
  }
});

test("each composition preserves short copy, leaves the QR clear and prevents cropped exports",()=>{
  for(const art of catalog) for(const url of ["","https://example.org"]) for(const large of [true,false]) {
    const base = {...seed,url,artId:art.id,theme:art.theme,title:"만나요",body:"예배 후"};
    assert(validFrame(initialFrame(base,large)),String(art.id));
    for(const composition of ["print","arch","paper"]) {
      const slide = {...base,composition};
      const block = layout(ctx,slide,large);
      assert(block,[art.id,url,large,composition].join(" "));
      assert.equal(block.parts.at(-1).positions.map(p=>p.line).join(""),slide.body);
      if(url) {
        const [x,y,size] = block.qr;
        assert(size>=336);
        for(const part of block.parts) {
          ctx.font=part.family;
          for(const p of part.positions) {
            const metrics=ctx.measureText(p.line);
            assert(p.x>=x+size || p.x+metrics.width<=x || p.y+metrics.actualBoundingBoxDescent<=y ||
              p.y-metrics.actualBoundingBoxAscent>=y+size, String(art.id));
          }
        }
      }
      if(composition==="print")assert.equal(layout(ctx,{...slide,body:"긴".repeat(600)},large),null);
    }
  }
});

test("projects and bulletin drafts transfer only the selected number, never the sample or private copy",()=>{
  const raw=projectFile(day,1,[sample],false);
  assert(raw.length<400 && !raw.includes("data:"));
  const restored=readProject(raw,day,1,[seed]).slides[0];
  assert.equal(restored.artId,54);
  assert.equal(restored.checked,false);
  const edition={original:[seed],drafts:[seed]};
  const next={...seed,body:"시간 변경"};
  const file=workingFile(day,1,edition,[sample],false);
  const updated=openWorkingFile(file,day,2,{original:[next],drafts:[next]}).slides[0];
  assert.equal(updated.artId,54);
  assert.equal(updated.body,next.body);
  const row={id:"public",title:seed.title,body:"공개 정보",image:""};
  const plan={id:row.id,index:0,theme:seed.theme,composition:"print",artId:54};
  const result=applyPosters(day,1,[seed.title],[row],[plan])[0];
  assert.equal(result.poster.artId,54);
  assert.equal(result.body,row.body);
  for(const artId of [null,0,151,1.1,"54","../file",{},[4]]) {
    assert.throws(()=>readProject(projectFile(day,1,[{...sample,artId}],false),day,1,[seed]));
    assert(!validPlan({...result.poster,artId}));
  }
});

test("concurrent canvases share a decode and recently used art survives eviction, failed loads retry",async()=>{
  const seen=[];
  class Image {
    decode(){seen.push(this.src);return this.src.includes("/6.webp") && seen.filter(x=>x===this.src).length===1 ?
      Promise.reject(Error("retry")) : Promise.resolve();}
  }
  const mock = appModuleLoader({globals:{Image,document:{fonts:{load:async()=>[1]}}},
    mocks:{"./slide-design":{font:()=>"",usesPoster:()=>true,drawSlide:()=>true}}});
  const {render}=mock(root+"studio-render.ts");
  const renderId=artId=>render({getContext:()=>({setTransform(){}})}, {...seed,artId},false);
  await Promise.all([renderId(1),renderId(1),renderId(1)]);
  for(const id of [2,3,4,1,5,1,2]) await renderId(id);
  assert.equal(seen.length,6);
  assert.equal(seen.filter(s=>s.endsWith("/1.webp")).length,1);
  await assert.rejects(renderId(6));
  await renderId(6);
  assert.equal(seen.length,8);
});

test("short captions stay above the raised hands and walking figures",()=>{
  const { artRegions }=load(root+"art-layout.ts");
  for(const id of [39,58]) {
    const art=getArt(id);
    const {boxes}=artRegions({...seed,title:art.subject,body:"함께할 수 있는 사역을 알려주세요"},art,false);
    const body=boxes.at(-1);
    assert(body.y+body.height/2 < 470);
  }
});

test("projection masters stay full HD and bounded without changing the other 16 designs",()=>{
  let bytes=0;
  const keys=new Set();
  for(const art of catalog) {
    const key=artKey(art,"hd");
    if(art.id>84 && art.id<=100) {
      assert.equal(key,artKey(art));
      continue;
    }
    assert.equal(key,"hd/"+art.id);
    assert.equal(artKey(art,"light"),"collection/"+art.id);
    const file=readFileSync("public/newave/slides/"+key+".webp");
    assert.equal(file.toString("ascii",8,16),"WEBPVP8 ");
    assert.equal(file.readUInt16LE(26)&0x3fff,1920);
    assert.equal(file.readUInt16LE(28)&0x3fff,1080);
    assert(file.length<=224*1024,key);
    bytes+=file.length;
    keys.add(key);
  }
  assert.equal(keys.size,134);
  assert(bytes<20*1024*1024);
});

test("the studio and export share one HD request, bulletin and comparison use the light copy",async()=>{
  const seen=[];
  class Image { decode(){seen.push(this.src);return Promise.resolve();} }
  const mock=appModuleLoader({globals:{Image,document:{fonts:{load:async()=>[1]}}},
    mocks:{"./slide-design":{font:()=>"",usesPoster:()=>true,drawSlide:()=>true}}});
  const {render}=mock(root+"studio-render.ts");
  const canvas={getContext:()=>({setTransform(){}})};
  await render(canvas,sample,false,null,true);
  await render(canvas,sample,true);
  assert.deepEqual(seen,["/newave/slides/hd/54.webp"]);
  await render(canvas,sample,false,null,true,"light");
  await render(canvas,sample,true);
  assert.deepEqual(seen,["/newave/slides/hd/54.webp","/newave/slides/collection/54.webp"]);
});

test("cover headlines follow edited copy, keep forced line breaks and round-trip as IDs",()=>{
  const { artRegions }=load(root+"art-layout.ts");
  const { coverSeries }=load(root+"art-catalog.ts");
  const covers=catalog.filter(art=>art.cover);
  assert.equal(covers.length,50);
  assert.equal(coverSeries.length*10,covers.length);
  for (const art of covers) {
    const slide={...seed,theme:art.theme,artId:art.id,title:"함께\n예배해요",body:"주일 오후 4시"};
    const {boxes}=artRegions(slide,art,false);
    assert.equal(boxes[0].text.toLowerCase(),"newave");
    assert.equal(artRegions({...slide,title:art.subject},art,false).boxes[0].text,art.caption);
    assert.equal(artRegions(slide,art,true).boxes.length,2);
    const block=layout(ctx,slide);
    assert(block,art.name);
    assert.equal(block.parts.at(-2).positions.map(p=>p.line).join("\n"),slide.title);
    const restored=readProject(projectFile(day,1,[slide],false),day,1,[seed]);
    assert.equal(restored.slides[0].artId,art.id);
    assert(validPlan({day,revision:1,artId:art.id,theme:art.theme,composition:"print"}));
  }
});
