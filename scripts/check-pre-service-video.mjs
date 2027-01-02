import assert from "node:assert/strict";
import { mkdirSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright-core";
import { base, withRoutingServer } from "./routing-server.mjs";

// Run the actual Preview fixture against the same app/renderer/encoder as live
// Preview, on an isolated CI Chrome instance with no real account or DB.
const output = "pre-service-video-proof";
mkdirSync(output, { recursive: true });
const path = output + "/Newavely-Preview-10min.mp4";

await withRoutingServer(async () => {
  const browser = await chromium.launch({ channel: "chrome" });
  try {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, serviceWorkers: "block", acceptDownloads: true });
    await ctx.addCookies([{ url: base, name: "newavely-locale", value: "ko" }]);
    const page = await ctx.newPage();
    const requests = [];
    await ctx.route("**/*", route => {
      const url = new URL(route.request().url());
      return url.origin === base || url.protocol === "blob:" || url.protocol === "data:" ? route.continue() : route.abort();
    });
    await page.goto(base + "/worship/preview/announcements?view=video");
    const generate = page.getByRole("button", {name:"10분 MP4 생성", exact:true});
    await generate.waitFor();
    await page.evaluate(() => document.fonts.ready);
    // Verify responsive controls before the actual long render.
    await page.setViewportSize({width:390,height:844});
    assert(await generate.evaluate(el => el.scrollWidth <= el.clientWidth + 1 &&
      el.getBoundingClientRect().width <= innerWidth && el.getBoundingClientRect().height >= 44));
    await page.setViewportSize({width:1280,height:900});
    // Insert a video-only image before the QR slide. Seven slides start the
    // same loop at 00:00 and 07:00, so the corners should remain unchanged.
    await page.locator('main input[type="file"]').setInputFiles("public/newave/slides/night.webp");
    assert(await generate.isDisabled());
    await page.getByRole("combobox", { name: "순서", exact: true }).selectOption("1");
    await page.getByRole("combobox", { name: "타이머", exact: true }).selectOption("left");
    await page.getByRole("button", { name: "내용과 타이머 위치 확인", exact: true }).click();
    assert(await generate.isEnabled());
    const supported = await page.evaluate(async () => {
      if (typeof VideoEncoder === "undefined") return false;
      for (const codec of ["avc1.420028","avc1.42E028"]) {
        if ((await VideoEncoder.isConfigSupported({codec,width:1920,height:1080,framerate:30,
          bitrate:3000000,bitrateMode:"variable",latencyMode:"quality",avc:{format:"avc"}})).supported) return true;
      }
      return false;
    });
    assert(supported, "Chrome runner has no H.264 WebCodecs encoder");
    const cdp = await browser.newBrowserCDPSession();
    const before = (await cdp.send("SystemInfo.getProcessInfo")).processInfo;
    const start = performance.now();
    const requestListener = req => requests.push({method:req.method(), type:req.resourceType()});
    page.on("request", requestListener);
    await generate.click();
    await page.waitForFunction(() => !!document.querySelector("video") || !!document.querySelector("main [role=alert]"), null, {timeout: 10 * 60 * 1000});
    const failure = page.locator("main [role=alert]");
    assert.equal(await failure.count(), 0, await failure.allTextContents());
    const video = page.locator("video");
    await video.waitFor();
    const elapsed = (performance.now() - start) / 1000;
    const after = (await cdp.send("SystemInfo.getProcessInfo")).processInfo;
    const beforeById = new Map(before.map(p => [p.id,p.cpuTime]));
    const cpu = after.reduce((sum,p)=>sum+Math.max(0,p.cpuTime-(beforeById.get(p.id)??0)),0);
    page.off("request", requestListener);
    await page.waitForFunction(() => document.querySelector("video")?.readyState >= 1);
    const meta = await video.evaluate(v => ({duration:v.duration,width:v.videoWidth,height:v.videoHeight}));
    assert.deepEqual(meta,{duration:600,width:1920,height:1080});
    assert.equal(requests.filter(r => r.method === "POST").length,0,"Fixture encoding must not post to the server");
    const downloadPromise = page.waitForEvent("download");
    await page.getByRole("link", {name:"테스트 MP4 다운로드"}).click();
    await (await downloadPromise).saveAs(path);
    console.log("BROWSER_VIDEO_PROOF", JSON.stringify({ ...meta, sizeBytes:statSync(path).size,
      elapsedSeconds:Number(elapsed.toFixed(2)), chromeProcessCpuSeconds:Number(cpu.toFixed(2)), posts:0 }));
    const ffprobe = JSON.parse(execFileSync("ffprobe", ["-v","error","-show_streams","-show_format","-of","json",path], {encoding:"utf8"}));
    assert.equal(ffprobe.streams.length,1);
    const track = ffprobe.streams[0];
    assert.equal(track.codec_name,"h264");
    assert.equal(track.width,1920); assert.equal(track.height,1080);
    assert.equal(track.avg_frame_rate,"30/1"); assert.equal(track.nb_frames,"18000");
    assert.equal(Number(ffprobe.format.duration),600);
    // Decode frames from the actual exported MP4, not just its headers.
    for (const [time,label] of [[0,"start"],[419.9,"before-timer"],[420,"timer-start"],[421,"timer-next"],[430,"video-only"],[440,"qr"],[599.966,"end"]]) {
      execFileSync("ffmpeg", ["-v","error","-ss",String(time),"-i",path,"-frames:v","1","-y",output+"/"+label+".png"]);
      assert(statSync(output+"/"+label+".png").size>0);
    }
    const corner = label => execFileSync("ffmpeg", ["-v","error","-i",output+"/"+label+".png",
      "-vf","crop=40:40:0:1040,scale=1:1","-pix_fmt","rgb24","-f","rawvideo","pipe:1"]);
    const startCorner = corner("start"), timerCorner = corner("timer-start");
    assert.equal(startCorner.length, 3);
    assert.equal(timerCorner.length, 3);
    assert(timerCorner.every((value, i) => Math.abs(value - startCorner[i]) < 20), "Timer must not shrink the slide");
    const status = await page.locator("main [role=status]").allTextContents();
    const size = statSync(path).size;
    console.log("VIDEO_PROOF", JSON.stringify({duration:meta.duration,width:meta.width,height:meta.height,
      frames:track.nb_frames,fps:track.avg_frame_rate,codec:track.codec_name,sizeBytes:size,
      elapsedSeconds:Number(elapsed.toFixed(2)),chromeProcessCpuSeconds:Number(cpu.toFixed(2)),
      fetchXhr:requests.filter(r=>["fetch","xhr"].includes(r.type)).length,posts:0,fixtureStatus:status}));
  } finally { await browser.close(); }
});
