import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const root = "src/app/worship/announcements/";
const load = appModuleLoader();
const { coverFrame, scenes, stripTop } = load(root+"layer-cover.ts");
const { changeSlide, projectFile, readProject } = load(root+"studio-project.ts");
const { workingFile, openWorkingFile } = load(root+"slide-reconcile.ts");
const { layout, drawSlide } = load(root+"slide-design.ts");
const day="2027-01-03";
const seed={title:"모임",body:"예배 후 신청",url:"",theme:"group",phase:"start",checked:true,composition:"print"};
const edition={drafts:[seed],original:[seed]};

test("the original and extended photo covers remain selectable together", () => {
  for (const id of ["friends", "lake", "dove", "hands", "bloom", "city", "bow"]) {
    assert.ok(scenes.includes(id), id);
    assert.equal(coverFrame(id, false).cover.scene, id);
  }
});

test("layered covers travel with the matched slide in drafts and team files without restoring approval",()=>{
  for (const scene of scenes) {
    const frame=coverFrame(scene,false);
    Object.assign(frame.cover,{text:"우리 함께",overlap:61,front:true,size:75,color:"#a4bd81"});
    const slide=changeSlide(seed,{frame},seed);
    assert(!slide.checked && slide.review);
    const saved=projectFile(day,1,[slide],false);
    const reopened=readProject(saved,day,1,[seed]).slides[0];
    assert.equal(JSON.stringify(reopened.frame),JSON.stringify(frame));
    const draft=workingFile(day,1,edition,[slide],false);
    const next={...seed,body:"내일 만나요"};
    const result=openWorkingFile(draft,day,2,{drafts:[next],original:[next]}).slides[0];
    assert.equal(result.frame.cover.text,"우리 함께");
    assert.equal(result.body,next.body);
    assert(!result.checked && result.review);
    assert(!saved.includes("base64"));
  }
});

test("import rejects untrusted artwork paths, fonts and malformed headline controls",()=>{
  const frame=coverFrame("lake",false);
  for (const patch of [{scene:"../file"},{scene:"__proto__"},{face:"custom"},{size:49},{overlap:101},
    {text:"a".repeat(33)},{text:"a\nb"},{color:"black"},{sky:null},{front:"false"}]) {
    const slide={...seed,frame:{...frame,cover:{...frame.cover,...patch}}};
    assert.throws(()=>readProject(projectFile(day,1,[slide],false),day,1,[seed]));
  }
});

test("projection order is reversible, required copy and QR stay clear, overflow fails closed",()=>{
  for(const scene of scenes) {
    const file=readFileSync("public/newave/slides/layers/"+scene+".webp");
    assert.equal(file.toString("ascii",8,12),"WEBP");
    assert(file.length<320*1024);
    const log=[];
    const ctx=new Proxy({
      measureText(s){return {width:s.length*35,actualBoundingBoxLeft:0,actualBoundingBoxRight:s.length*35,
        actualBoundingBoxAscent:35,actualBoundingBoxDescent:5};},
      drawImage(image){log.push(image);},fillText(s){log.push(s);},
    },{get:(o,k)=>o[k]??(()=>{})});
    const frame=coverFrame(scene,true);
    const slide={...seed,frame,url:"https://example.org"};
    const block=layout(ctx,slide);
    for(const part of block.parts)for(const p of part.positions) {
      assert(p.y>stripTop && p.x+ctx.measureText(p.line).width<block.qr[0]);
    }
    for(const front of [false,true]){
      frame.cover.front=front;
      log.length=0;
      assert(drawSlide(ctx,slide,"photo","qr",false,false,"mask"));
      const word=frame.cover.text;
      assert.deepEqual(log,["photo",...front?["mask",word]:[word,"mask"],slide.title,slide.body,"qr"]);
    }
    assert.throws(()=>drawSlide(ctx,slide,undefined,"qr"));
    assert.equal(drawSlide(ctx,{...slide,body:"공간 초과 ".repeat(200)},undefined,"qr",false,false,"mask"),false);
  }
});
