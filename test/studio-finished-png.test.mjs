import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const path = "src/app/worship/announcements/finished-png.ts";
const { inspectFinishedPng, finishedPngMaxBytes, finishedPngMaxPixels, finishedPngErrorMessage } = appModuleLoader()(path);

function file(width, height, opts = {}) {
  const header = Buffer.alloc(33);
  header.writeUInt32BE(opts.signature ?? 0x89504e47, 0);
  header.writeUInt32BE(0x0d0a1a0a, 4);
  header.writeUInt32BE(opts.chunkLength ?? 13, 8);
  header.writeUInt32BE(0x49484452, 12);
  header.writeUInt32BE(width, 16);
  header.writeUInt32BE(height, 20);
  return { type: opts.type ?? "image/png", size: opts.size ?? 33, slice: () => new Blob([header]) };
}

test("PNG preflight accepts files over the old size limit and valid 4K dimensions", async () => {
  assert.equal(finishedPngMaxBytes, 20 * 1024 * 1024);
  assert.equal(finishedPngMaxPixels, 16_777_216);
  for(const candidate of [file(3840,2160,{size:15*1024*1024}),file(4096,4096,{size:finishedPngMaxBytes}),file(1920,1080,{type:""}),file(1920,1080,{type:"application/octet-stream"})]) {
    assert.ok((await inspectFinishedPng(candidate)).width > 0);
  }
});

test("unsafe files fail before decoding, with distinct messages", async () => {
  for (const [candidate, code] of [
    [file(1920,1080,{size:finishedPngMaxBytes+1}),"file-size"],
    [file(4097,4096),"pixel-count"],
    [file(0,1080),"pixel-count"],
    [file(7680,4320),"pixel-count"],
    [file(0xffffffff,0xffffffff),"pixel-count"],
    [file(1920,1080,{signature:0}),"format"],
    [file(1920,1080,{chunkLength:12}),"format"],
    [file(1920,1080,{size:12}),"format"],
    [file(1920,1080,{type:"image/jpeg"}),"format"],
  ]) {
    await assert.rejects(inspectFinishedPng(candidate),error=>{
      assert.equal(error.code,code);
      assert.ok(finishedPngErrorMessage(error,true).length);
      assert.ok(finishedPngErrorMessage(error,false).length);
      return true;
    });
  }
});

test("the importer releases image, object URL and FHD canvas even on failure", async () => {
  for (const fail of [false,true]) {
    const calls=[];
    let canvas;
    class ImageMock {
      naturalWidth=3840; naturalHeight=2160;
      async decode(){ if(fail) throw Error("broken"); }
      removeAttribute(name){ calls.push(["remove",name]); }
    }
    class ReaderMock {
      readAsDataURL(){ this.result="data:image/png;base64,AAAA"; this.onload(); }
    }
    const mock=appModuleLoader({globals:{
      Image:ImageMock,FileReader:ReaderMock,
      URL:{createObjectURL:()=>"blob:fixture",revokeObjectURL:url=>calls.push(["revoke",url])},
      document:{createElement:()=>{
        canvas={width:0,height:0,getContext:()=>({fillRect(){},drawImage(...args){calls.push(["draw",...args.slice(1)]);}}),
          toBlob(done,type){assert.equal(type,"image/png");assert.equal(canvas.width,1920);assert.equal(canvas.height,1080);
            assert.ok(calls.some(x=>x[0]==="revoke"));done({type,size:12});}};
        return canvas;
      }},
    }});
    const {importFinished}=mock(path);
    if(fail) await assert.rejects(importFinished(file(3840,2160)),error=>error.code==="decode");
    else {
      assert.equal(await importFinished(file(3840,2160)),"data:image/png;base64,AAAA");
      assert.deepEqual(calls.find(x=>x[0]==="draw"),["draw",0,0,1920,1080]);
    }
    assert.equal(calls.filter(x=>x[0]==="revoke").length,1);
    assert.equal(canvas.width,0);
    assert.equal(canvas.height,0);
  }
});
