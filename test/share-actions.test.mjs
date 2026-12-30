import test from "node:test";
import assert from "node:assert/strict";
import { loadTsModule } from "./load-ts-module.mjs";

const {nativeShareAvailable,shareWithDevice} = loadTsModule("../src/lib/share-actions.ts");
const payload = {title:"Newavely", text:"Approved notice", url:"https://example.org/bulletin"};

test("native sharing is invoked once, synchronously with the click", async () => {
  let calls = 0;
  const device = {canShare: data => data === payload, share: data => { calls++; assert.equal(data,payload); return Promise.resolve(); }};
  const pending = shareWithDevice(device,payload);
  assert.equal(calls,1);
  assert.equal(await pending,"shared");
  assert.equal(calls,1);
});
test("unsupported, invalid and cancelled shares do not retry or copy", async () => {
  assert.equal(nativeShareAvailable({},payload),false);
  assert.equal(await shareWithDevice({},payload),"unavailable");
  let calls=0;
  assert.equal(await shareWithDevice({canShare:()=>false,share:()=>{calls++;}},payload),"unavailable");
  assert.equal(calls,0);
  assert.equal(await shareWithDevice({share:()=>{calls++;throw {name:"AbortError"};}},payload),"cancelled");
  assert.equal(calls,1);
  assert.equal(await shareWithDevice({share:()=>Promise.reject(new Error("failed"))},payload),"failed");
});
test("capability probing safely handles browser exceptions", () => {
  assert.equal(nativeShareAvailable({canShare:()=>{throw new Error("no");},share:()=>{}},payload),false);
});

const { bulletinShareText, approvedAnnouncementShareText, cueShareText, prayerShareText } = loadTsModule("../src/lib/content-share-text.ts");
const row = (title, body, extra={}) => ({id:title,title,body,person:"PRIVATE PERSON",url:"https://example.org/private",image:"https://example.org/signed",standing:false,...extra});
test("published bulletin includes only visible worship and announcements, never note or asset fields", () => {
  const text = bulletinShareText("Newave", "2026-12-27", {time:"13:00",sections:[
    {title:"예배 순서",visible:true,rows:[row("Welcome","Welcome everyone")]},
    {title:"광고",visible:true,rows:[row("Notice","Public notice")]},
    {title:"말씀노트",visible:true,rows:[row("Notes","PRIVATE NOTES")]},
    {title:"광고",visible:false,rows:[row("Draft","PRIVATE DRAFT")]},
  ]}, "en");
  assert.match(text,/Welcome everyone/);
  assert.match(text,/Public notice/);
  assert.doesNotMatch(text,/PRIVATE|example\.org/);
});
test("prayer summary includes song names and scripture references, not leader details or private prayer requests",()=>{
  const text = prayerShareText("2026-12-30",[
    {title:"기도",detail:"PRIVATE NAME"},
    {title:"찬양",detail:"Song title\nPRIVATE LYRICS"},
    {title:"묵상/나눔",detail:"John 1:1\nPRIVATE DISCUSSION"},
    {title:"기도제목 나눔",detail:"PRIVATE REQUEST"},
  ],"Prayer");
  assert.match(text,/Song title/);
  assert.match(text,/John 1:1/);
  assert.doesNotMatch(text,/PRIVATE/);
});
test("approved announcements preserve phase and item order without source URLs",()=>{
  const rows = [
    {title:"Closing",body:"End",phase:"end",url:"https://example.org/private"},
    {title:"Welcome",body:"Start",phase:"start",url:"https://example.org/private"},
    {title:"Second",body:"Then",phase:"start",url:""},
  ];
  const text = approvedAnnouncementShareText("2026-12-27",rows,k=>k,"en");
  assert.ok(text.indexOf("Welcome")<text.indexOf("Second") && text.indexOf("Second")<text.indexOf("Closing"));
  assert.doesNotMatch(text,/example\.org/);
});
test("cue text excludes unpermitted notices and preserves draft status and timing",()=>{
  const cues=[{title:"cueAnnouncements",start:"13:00",seconds:60,runtime:"01:00",notices:[{title:"Restricted",body:"Private body",url:"https://example.org/private"}]}];
  const text=cueShareText({day:"2026-12-27",draft:true,canAds:false},cues,k=>k,v=>v||"");
  assert.match(text,/cueDraft/);
  assert.match(text,/13:00/);
  assert.doesNotMatch(text,/Restricted|Private body|example\.org/);
  assert.match(cueShareText({day:"2026-12-27",canAds:true},cues,k=>k,v=>v||""),/Restricted/);
});
test("cue text follows the edited order and uses custom item titles",()=>{
  const cues=[
    {title:"cueCustom",label:"Testimony",start:"14:00",seconds:75,runtime:"01:15"},
    {title:"cuePrayer",start:"14:01:15",seconds:60,runtime:"01:00"},
  ];
  const text=cueShareText({day:"2027-01-03",canAds:true},cues,k=>k,v=>v||"");
  assert.match(text,/14:00 · Testimony \(01:15\)\n\n14:01:15 · cuePrayer/);
  assert.doesNotMatch(text,/cueCustom/);
});
