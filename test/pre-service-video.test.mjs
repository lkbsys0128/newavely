import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { loadTsModule } from "./load-ts-module.mjs";

const base = "../src/app/worship/announcements/";
const { framePlan, timerText, drawVideoFrame, VIDEO_FRAMES, VIDEO_FPS } = loadTsModule(base + "pre-service-video.ts");
const { avcMp4Parts } = loadTsModule(base + "pre-service-mp4.ts");
const studio = readFileSync(new URL(base + "slide-studio.tsx", import.meta.url), "utf8");

test("exact ten minutes, ten-second stages, ordered repeat and countdown boundaries", () => {
  assert.equal(VIDEO_FPS, 30);
  assert.equal(VIDEO_FRAMES, 18000);
  assert.deepEqual([framePlan(0, 7).slide, framePlan(299, 7).slide, framePlan(300, 7).slide], [0, 0, 1]);
  assert.equal(framePlan(2100, 7).slide, 0);
  assert.equal(framePlan(419 * 30 + 29, 7).countdown, null);
  assert.equal(timerText(framePlan(420 * 30, 7).countdown), "03:00");
  assert.equal(timerText(framePlan(421 * 30, 7).countdown), "02:59");
  assert.equal(timerText(framePlan(VIDEO_FRAMES - 2, 7).countdown), "00:01");
  assert.equal(timerText(framePlan(VIDEO_FRAMES - 1, 7).countdown), "00:00");
  assert.throws(() => framePlan(VIDEO_FRAMES, 7));
  assert.throws(() => framePlan(0, 0));
  assert.throws(() => framePlan(0, 61));
  assert.equal(new Set(Array.from({ length: 60 }, (_, i) => framePlan(i * 300, 60).slide)).size, 60);
});

test("clock overlays the same full-bleed slide from 03:00 to 00:00", () => {
  const drawn = [], text = [], panels = [];
  const ctx = {
    setTransform() {}, fillRect() {}, beginPath() {}, fill() {},
    roundRect(...args) { panels.push(args); },
    drawImage(...args) { drawn.push(args); }, fillText(...args) { text.push(args); },
  };
  drawVideoFrame(ctx, "slide", null);
  assert.equal(text.length, 0);
  assert.equal(panels.length, 0);
  drawVideoFrame(ctx, "slide", 180);
  drawVideoFrame(ctx, "slide", 0, "left");
  assert.equal(drawn.length, 3);
  for (const frame of drawn) assert.deepEqual(frame, ["slide", 0, 0, 1920, 1080]);
  assert.deepEqual(text.map(t => t[0]), ["03:00", "00:00"]);
  for (const [i, [x, y, w, h]] of panels.entries()) {
    assert(x >= 0 && x + w <= 1920 && y >= 900 && y + h <= 1080);
    assert.equal(text[i][1], x + w / 2);
    assert(text[i][2] > y && text[i][2] < y + h);
  }
  assert(panels[0][0] > 1500 && panels[1][0] < 100);
});

const { initialPlaylist, moveExtra, timerPosition, canAddImages } = loadTsModule(base + "video-playlist.ts");

test("video-only images move independently and retain the correct QR source", () => {
  const originals = initialPlaylist(3);
  const list = [...originals, { file: { name: "first.png" } }, { file: { name: "second.jpg" } }];
  const arranged = moveExtra(moveExtra(list, 3, 0), 4, 2);
  assert.deepEqual(arranged.map(entry => entry.original ?? entry.file.name), ["first.png", 0, "second.jpg", 1, 2]);
  assert.deepEqual(arranged.filter(entry => "original" in entry), Array.from(originals));
  assert.equal(moveExtra(arranged, 1, 3), arranged);
  const slides = [{ title: "Welcome", theme: "sky", body: "Today", url: "https://example.org" }];
  assert.equal(timerPosition(arranged[1], slides, false), "left");
  assert.equal(timerPosition(arranged[0], slides, false), "right");
  assert.equal(timerPosition({ ...arranged[0], side: "left" }, slides, false), "left");
  assert.equal(timerPosition(arranged[1], [{ ...slides[0], url: "" }], false), "right");
});

test("reject unsupported, oversized or excess files before export", () => {
  const png = { type: "image/png", size: 8 * 1024 * 1024 };
  assert.equal(canAddImages(initialPlaylist(59), [png]), undefined);
  assert.equal(canAddImages(initialPlaylist(59), [png, png]), "limit");
  assert.equal(canAddImages([], [{ type: "image/svg+xml", size: 50 }]), "invalid");
  assert.equal(canAddImages([], [{ ...png, size: png.size + 1 }]), "invalid");
  assert.equal(canAddImages([{ file: png }], Array(8).fill(png)), "invalid");
});

function boxes(buffer, start = 0, end = buffer.length) {
  const result = [];
  for (let p = start; p < end;) {
    const size = buffer.readUInt32BE(p), type = buffer.toString("ascii", p + 4, p + 8);
    assert(size >= 8 && p + size <= end);
    result.push({ type, start: p + 8, end: p + size });
    p += size;
  }
  return result;
}

test("MP4 sample table and duration match 18000 frames at 30fps", () => {
  const samples = Array.from({length: VIDEO_FRAMES}, (_, i) => ({data: Uint8Array.of(0,0,0,1,i%2), key: i%60===0}));
  const file = Buffer.concat(avcMp4Parts(samples, Uint8Array.of(1,66,0,40,255,225,0), 1920,1080,30));
  const [ftyp, moov, mdat] = boxes(file);
  assert.deepEqual([ftyp.type, moov.type, mdat.type], ["ftyp","moov","mdat"]);
  const child = (parent, type) => boxes(file, parent.start, parent.end).find(b => b.type === type);
  const mvhd = child(moov,"mvhd");
  assert.equal(file.readUInt32BE(mvhd.start+12),30000);
  assert.equal(file.readUInt32BE(mvhd.start+16),18000000);
  const stbl = child(child(child(child(moov,"trak"),"mdia"),"minf"),"stbl");
  assert.equal(file.readUInt32BE(child(stbl,"stts").start+8),VIDEO_FRAMES);
  assert.equal(file.readUInt32BE(child(stbl,"stco").start+8),mdat.start);
  assert.equal(file.readUInt32BE(child(stbl,"stss").start+4),300);
  assert.equal(mdat.end-mdat.start,VIDEO_FRAMES*5);
  assert.throws(() => avcMp4Parts([{data:Uint8Array.of(1),key:false}], Uint8Array.of(1,66,0,40,255,225,0),1920,1080,30));
});

test("video export uses the confirmed studio and rechecks the existing authorization before and after local rendering", () => {
  const fn = studio.slice(studio.indexOf("async function downloadVideo"), studio.indexOf("const selectLabel"));
  assert.match(fn, /demo \|\| !confirmed \|\| !approved \|\| locked/);
  assert.match(fn, /!video\.ready/);
  assert.match(fn, /\.\.\.video\.options/);
  assert.match(fn, /slides\.some\(slide => !slide\.checked\)/);
  assert.equal((fn.match(/await checkSlideApproval\(day, revision\)/g) ?? []).length,2);
  assert(fn.indexOf("checkSlideApproval") < fn.indexOf("makePreServiceVideo"));
  assert(fn.lastIndexOf("checkSlideApproval") < fn.indexOf("save(file"));
  assert.match(fn,/await import\("\.\/pre-service-video"\)/);
});

test("local pipeline renders each original once, encodes all 18000 frames, and never needs fetch", async () => {
  const { default: ts } = await import("typescript");
  const { runInNewContext } = await import("node:vm");
  const code = ts.transpileModule(readFileSync(new URL(base + "pre-service-video.ts", import.meta.url), "utf8"),
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } }).outputText;
  const loaded = { exports: {} }, drawn = [], frames = [], progress = [], originals = [];
  class FakeVideoFrame {
    constructor(source, {timestamp}) { this.timestamp = timestamp; }
    close() {}
  }
  class FakeEncoder {
    static async isConfigSupported() { return { supported: true }; }
    state = "unconfigured";
    encodeQueueSize = 0;
    constructor({output}) { this.output = output; }
    configure() { this.state = "configured"; }
    encode(frame, opts) {
      frames.push(frame.timestamp);
      this.output({ timestamp: frame.timestamp, byteLength: 5, type: opts.keyFrame ? "key" : "delta",
        copyTo: data => data.set([0,0,0,1,0]) },
      frames.length === 1 ? { decoderConfig: { description: Uint8Array.of(1,66,0,40,255,225,0) } } : {});
    }
    async flush() {}
    close() { this.state = "closed"; }
  }
  const context = {
    module: loaded, exports: loaded.exports, require: () => ({avcMp4Parts}),
    VideoEncoder: FakeEncoder, VideoFrame: FakeVideoFrame, Blob, Uint8Array, ArrayBuffer, DOMException,
    createImageBitmap: async () => ({ close() {} }),
    setTimeout: fn => queueMicrotask(fn),
    document: { createElement: () => ({
      getContext: () => ({ setTransform() {}, fillRect() {}, clearRect() {}, drawImage() {}, beginPath() {}, rect() {}, fill() {},
        fillText: value => drawn.push(value) }),
      toBlob: cb => cb(new Blob([Uint8Array.of(1)], {type:"image/png"})),
    }) },
  };
  runInNewContext(code, context);
  const make = loaded.exports.makePreServiceVideo;
  const blob = await make({ count: 7, signal: new AbortController().signal,
    drawSlide: async (_canvas, i) => { originals.push(i); return true; },
    progress: n => progress.push(n) });
  assert.deepEqual(originals,[0,1,2,3,4,5,6]);
  assert.equal(frames.length,18000);
  assert.equal(frames[0],0);
  assert.equal(frames.at(-1),599966667);
  assert.equal(drawn[0],"03:00");
  assert.equal(drawn.at(-1),"00:00");
  assert.equal(drawn.length,181);
  assert.equal(progress.at(-1),100);
  assert.equal(blob.type,"video/mp4");

  const controller = new AbortController();
  controller.abort();
  await assert.rejects(make({count:7,signal:controller.signal,drawSlide:async()=>true,progress:()=>{}}), {name:"AbortError"});
});
