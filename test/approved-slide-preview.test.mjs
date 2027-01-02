import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

function run(file, values) {
  const source = readFileSync("src/app/worship/announcements/" + file + ".ts", "utf8");
  const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const out = {};
  const dependencies = file === "slide-design" || file === "slide-posters" ? run("slide-series", {}) : null;
  new Function("exports","require","process",js)(out, key => key === "./slide-series" ? dependencies : values, values);
  return out;
}
test("Slide production requires verified owner, admin or service team",async()=>{
  const values={
    cache: f=>f, getRequestAuth:async()=>({user:{app_metadata:{}}}),
    getRenderNavigation:async()=>({role:"member"}),myWorshipAccess:async()=>({teams:["service"]}),
    env:{VERCEL_ENV:"preview",NEXT_PUBLIC_SUPABASE_URL:"https://xghrctxjtjnnhnpqvzav.supabase.co"}
  };
  const access=run("slide-access",values).canUseSlidePreview;
  assert.equal(await access(),true);
  values.env.VERCEL_ENV="production";assert.equal(await access(),true);
  values.env.VERCEL_ENV="preview";values.env.ROLE_LAB_ENABLED="true";assert.equal(await access(),false);
  values.env.ROLE_LAB_ENABLED="false";
  values.myWorshipAccess=async()=>({teams:["music"],duties:[{task:"adSlides"}]});assert.equal(await access(),false);
  values.getRenderNavigation=async()=>({role:"owner"});assert.equal(await access(),true);
  values.getRequestAuth=async()=>({user:null});assert.equal(await access(),false);
});
test("browser ZIP uses ordered, uncompressed, UTF-8 filenames",async()=>{
  const { storedZip } = appModuleLoader({ globals: { Blob, TextEncoder } })("src/lib/stored-zip.ts");
  const data=Uint8Array.of(1,2,3).buffer;
  const bytes=await storedZip([{name:"01_안내.png",data},{name:"02_환영.png",data}]).arrayBuffer();
  const v=new DataView(bytes);
  assert.equal(v.getUint32(0,true),0x04034b50);
  assert.equal(v.getUint16(6,true),0x800);
  assert.equal(v.getUint16(v.byteLength-12,true),2);
  assert.equal(v.getUint32(v.getUint32(v.byteLength-6,true),true),0x02014b50);
});

test("Role Lab sample requires an isolated Preview and a synthetic service team account", async () => {
  const values = {
    cache: f => f,
    readRoleLabConfig: env => env.ROLE_LAB_ENABLED === "true" ? {} : null,
    getRequestAuth: async () => ({ user: { app_metadata: { newavely_role_lab: true } } }),
    myWorshipAccess: async () => ({ teams: ["service"] }),
    env: { VERCEL_ENV: "preview", ROLE_LAB_ENABLED: "true" },
  };
  const sample = run("slide-access", values).canUseLabSlideSample;
  assert.equal(await sample(), true);
  values.env.VERCEL_ENV = "production";
  assert.equal(await sample(), false);
  values.env.VERCEL_ENV = "preview";
  values.env.ROLE_LAB_ENABLED = "false";
  assert.equal(await sample(), false);
  values.env.ROLE_LAB_ENABLED = "true";
  values.myWorshipAccess = async () => ({ teams: ["music"] });
  assert.equal(await sample(), false);
  values.myWorshipAccess = async () => ({ teams: ["service"] });
  values.getRequestAuth = async () => ({ user: { app_metadata: {} } });
  assert.equal(await sample(), false);
});

test("native deck keeps phase order, keeps original wording and omits other announcements", () => {
  const { prepareSlides, suggest, qrTarget, needsReview } = run("slide-design", {});
  const labels = ["예배 환영","새가족 등록","새가족 환영","송구영신예배","새로운 순 배정","뉴웨이브 MT","팀장님 인사","기타 안내"];
  assert.deepEqual(labels.map(x => suggest(x)), ["sky","desk","flowers","night","group","trip","letter","notice"]);
  const row = (title, phase, url="") => Object.freeze({ title, phase, body:"원본 그대로", category:"", url });
  const source = [row("후","end"),row("내부","other"),row("시작","start"),row("후2","end","https://example.org/signup")];
  const slides = prepareSlides(source);
  assert.deepEqual(slides.map(s=>s.title), ["시작","후","후2"]);
  assert.equal(slides[2].review,true);
  assert.equal(slides[2].checked,false);
  assert.equal(slides[2].url,"https://example.org/signup");
  slides[0].body = "화면용 편집";
  assert.equal(source[2].body,"원본 그대로");
  for (const url of ["javascript:alert(1)","http://example.org","https://user@example.org","https://example.org/"+"a".repeat(301)]) {
    assert.equal(qrTarget(url),"");
  }
  assert.equal(needsReview("알림","구두 전용"),true);
  assert.equal(needsReview("알림","206-555-0100"),true);
});

test("canvas layout keeps manual line breaks and blocks overflow instead of hiding words", () => {
  const { layout, wrap, drawSlide, themes } = run("slide-design", {});
  const ctx = { font:"", measureText(s) { return {width: Array.from(s).length * Number(this.font.match(/(\d+)px/)[1])}; } };
  assert.deepEqual(wrap("이름 하나\n이름 둘",6,s=>s.length,2),["이름 하나","이름 둘"]);
  assert.deepEqual(wrap("가나다라마바사",4,s=>s.length,2),["가나다라","마바사"]);
  for (const theme of Object.keys(themes)) {
    const slide = { title:"환영합니다", body:"첫 줄\n둘째 줄", theme, url:"" };
    assert.deepEqual(layout(ctx,slide).parts.flatMap(p=>p.positions.map(v=>v.line)).slice(-2),["첫 줄","둘째 줄"]);
    assert.equal(drawSlide(ctx,{ ...slide,body:"가".repeat(600) }),false);
    assert.equal(layout(ctx,{ ...slide,title:" " }),null);
    assert.throws(()=>drawSlide(ctx,{ ...slide, url:"https://example.org" }),/asset/);
  }
});

test("export checks the current user's permission and exact approved Sunday edition",async()=>{
  const day="2026-12-27";
  const data={day,revision:3,approved:true,approvedAt:"2026-12-27T13:00:00Z"};
  let reads=0, allowed=true;
  const values={isSunday:d=>d===day,canUseSlidePreview:async()=>allowed,
    getRequestAuth:async()=>({supabase:{rpc:async(name,args)=>{
      reads++;
      assert.equal(name,"read_weekly_announcements");
      assert.deepEqual(args,{p_day:day});
      return {data};
    }}})};
  const check=run("slide-action",values).checkSlideApproval;
  assert.equal(await check(day,3),"ok");
  assert.equal(await check(day,2),"changed");
  data.approved=false;
  assert.equal(await check(day,3),"changed");
  allowed=false;
  assert.equal(await check(day,3),"denied");
  assert.equal(await check("bad",3),"denied");
  assert.equal(reads,3);
});

test("design follows the subject across weeks, not phase or index", () => {
  const { prepareSlides, screenSlide, themes, slideFonts } = run("slide-design", {});
  const rows = ["예배팀의 마지막 인사", "새로운 순 배정", "뉴웨이브 MT", "송구영신예배",
    "새가족 환영", "새가족 등록 안내", "예배 환영"].map(title => Object.freeze({
    title, category: "", phase: "start", body: "안내", url: "",
  }));
  const originals = prepareSlides(rows);
  const deck = originals.map(screenSlide);
  assert.deepEqual(deck.map(s=>themes[s.theme][0].slice(0,2)), ["7A","6A","5C","4A","3C","2B","1A"]);
  assert.equal(deck[6].title, "Welcome");
  assert.equal(deck[2].title, "NEWAVE MT");
  assert.equal(originals[6].title, "예배 환영");
  assert.equal(originals[2].title, "뉴웨이브 MT");
  assert.equal(originals[4].review, true);
  assert.equal(screenSlide({...originals[6], title:"우리의 예배 환영"}).title, "우리의 예배 환영");
  assert.deepEqual(slideFonts("notice"), ["600 64px NWBody"]);
  for (const theme of deck.map(s=>s.theme)) {
    const file = readFileSync("public/newave/slides/" + theme + ".webp");
    assert.equal(file.toString("ascii",8,12), "WEBP");
  }
});

test("the same type size is used for every guest and event facts come from the input", () => {
  const { layout } = run("slide-design", {});
  const ctx = { font:"", measureText(s) { return {width:Array.from(s).length * parseInt(this.font.match(/(\d+)px/)[1])}; } };
  const slide = {title:"새가족 환영",body:"등록 명단\n(가나다, 라마바, 사아자)",theme:"flowers",url:""};
  const parts = layout(ctx,slide).parts;
  assert.deepEqual(parts.at(-1).positions.map(p=>p.line), ["가나다","라마바","사아자"]);
  assert.deepEqual(parts[0].positions.map(p=>p.line), ["새가족 환영","등록 명단"]);
  const night = layout(ctx,{...slide,title:"특별 기도회",theme:"night",body:"3월 4일 저녁 8시"});
  assert.deepEqual(night.parts.flatMap(p=>p.positions.map(v=>v.line)), ["Prayer","특별 기도회","3월 4일","저녁 8시"]);
  const trip = layout(ctx,{...slide,title:"봄 캠프",theme:"trip",body:"5월 1일\n신청 안내",url:"https://example.org/"});
  assert.ok(trip.parts.at(-1).positions[0].x < trip.qr[0]);
  assert.equal(layout(ctx,{...slide,body:Array(30).fill("가나다").join(",")}),null);
});

test("a two-line farewell keeps the closing phrase together", () => {
  const { layout } = run("slide-design", {});
  const ctx = { font:"", measureText(s) { return {width: Array.from(s).length * parseInt(this.font.match(/(\d+)px/)[1]) * .85}; } };
  const block = layout(ctx, { theme:"letter", title:"예배팀의 마지막 인사", body:"감사합니다", url:"" });
  assert.deepEqual(block.parts[1].positions.map(p=>p.line), ["예배팀의","마지막 인사"]);
});

test("projection keeps all text and QR codes inside the screen and rejects oversized scripts", () => {
  const { layout, themes } = run("slide-design", {});
  const ctx = { font:"", measureText(s) {
    const size = parseInt(this.font.match(/(\d+)px/)[1]);
    const width = Array.from(s).length * size * .65;
    return { width, actualBoundingBoxAscent: size * .7, actualBoundingBoxDescent: size * .2,
      actualBoundingBoxLeft: 0, actualBoundingBoxRight: width };
  } };
  for (const theme of Object.keys(themes)) {
    const slide = { theme, title:"안내", body:"첫 줄\n다음 줄", url:"https://example.org" };
    const block = layout(ctx, slide, true);
    assert.ok(block, theme);
    const [x,y,size] = block.qr;
    assert.ok(size >= 336 && x >= 115 && x+size <= 1805 && y >= 65 && y+size <= 990);
    for (const part of block.parts) {
      ctx.font = part.family;
      assert.ok(parseInt(part.family.match(/(\d+)px/)[1]) >= 84);
      for (const line of part.positions) {
        const m = ctx.measureText(line.line);
        const right = line.x+m.width, top = line.y-m.actualBoundingBoxAscent;
        const bottom = line.y+m.actualBoundingBoxDescent;
        assert.ok(line.x >= 115 && right <= 1805 && top >= 65 && bottom <= 990, theme);
        assert.ok(right <= x || line.x >= x+size || top >= y+size || bottom <= y, theme);
      }
    }
    assert.equal(layout(ctx,{...slide, body:"가".repeat(500)},true), null);
  }
});

test("summary extracts schedule, multiple service times and the original signup method", () => {
  const { summarizeSlide } = run("slide-summary", {});
  const base = Object.freeze({ theme:"trip", title:"봄 캠프", phase:"end", url:"https://example.org/form",
    review:true, checked:true, body:"- 4월 3일 오전 9시반에 빌딩3 에서 캠프를 진행합니다. 함께 친해지는 시간이 되길 바랍니다.\n- 신청은 QR로 해 주세요." });
  const safe = summarizeSlide(base);
  assert.match(safe.body, /QR/);
  const trip = summarizeSlide({ ...base,body:base.body.replace("신청은 QR로 해 주세요.","RSVP 신청해 주시기 바랍니다.") });
  assert.equal(trip.body,"4월 3일 오전 9시 30분\n빌딩 3\n참여 신청을 부탁드려요 (RSVP)");
  assert.equal(trip.phase, "end");
  assert.equal(trip.url,base.url);
  assert.equal(trip.review,true);
  assert.equal(trip.checked,false);
  assert.match(base.body,/9시반/);
  const service = summarizeSlide({ ...base, theme:"night", title:"특별 예배",
    body:"5월 18일 저녁6시, 8시 본당에서 특별 예배를 드립니다. 함께 기도하기를 바랍니다." });
  assert.equal(service.body,"5월 18일\n저녁 6시 · 8시   ·   본당");
});

test("summaries keep conditions, preserve sensitive review and avoid changing exceptions", () => {
  const { summarizeSlide } = run("slide-summary", {});
  const base = { title:"교육 안내",theme:"notice",review:false,checked:false };
  const intro = "함께 배우고 서로를 세워 가는 소중한 자리에 여러분을 진심으로 초대합니다. ";
  const key = "6월 4일 오후 3시 교육관에서 만나요. 신청 마감은 5월 31일입니다. 회비는 $20입니다.";
  const result = summarizeSlide({ ...base, body:intro + key });
  assert.equal(result.body,key.replaceAll(". ",".\n"));
  assert.equal(result.review,true);
  for (const note of ["취소되었습니다.","다음 주로 연기됩니다.","장소가 변경되었습니다.", "신청하지 마세요.",
    "등록이 필요하지 않습니다.","담당 206-555-0100","https://example.org/notice","교적부 참고"]) {
    const original = { ...base, body:intro + key + " " + note };
    assert.deepEqual(summarizeSlide(original),original);
  }
  const short = { ...base, body:"예배 후 로비에서 만나요." };
  assert.equal(summarizeSlide(short),short);
});

test("screen drafts preserve names and omit private reasons from farewell copy", () => {
  const { summarizeSlide } = run("slide-summary", {});
  const data = { title:"새가족 환영",theme:"flowers",body:"이번 주에 새로 등록해 주신 분들을 소개합니다.\n(가나다, 라마바, 사아자)",review:true };
  const welcome = summarizeSlide(data);
  assert.equal(welcome.body,"가나다, 라마바, 사아자");
  assert.match(welcome.title,/이번주|이번 주/);
  const ending = summarizeSlide({ ...data, title:"봉사팀장님 인사",theme:"letter",
    body:"2028년 한 해 동안 섬겨 주신 봉사팀장님이 개인적인 사유로 마지막 인사를 하십니다." });
  assert.match(ending.title,/마지막 인사/);
  assert.match(ending.body,/2028년/);
  assert.doesNotMatch(ending.body,/개인적/);
  assert.equal(ending.review,true);
});

test("print templates use the selected Sunday and event data, with separate QR and large-text paths", () => {
  const posters = run("slide-posters", {});
  const { prepareSlides, screenSlide, layout, usesPoster, slideFonts } = run("slide-design", posters);
  const { summarizeSlide } = run("slide-summary", {});
  const ctx = { font:"", measureText(text) {
    const size = Number(this.font.match(/(\d+)px/)[1]);
    const width = Array.from(text).reduce((w,c) => w + (/[가-힣]/u.test(c) ? .98 : .54) * size, 0);
    return { width, actualBoundingBoxLeft:0, actualBoundingBoxRight:width,
      actualBoundingBoxAscent:.76*size, actualBoundingBoxDescent:.16*size };
  }};
  const row = (title,body) => ({ title, body, phase:"start", url:"", category:"" });
  const day = "2028-05-14";
  const deck = prepareSlides([
    row("예배 환영","모두 환영합니다"), row("새가족 등록","예배 후 뒤쪽 웰컴팀으로 와 주세요.\n처음 오신 분은\n목사님과 인사를 나눠 주세요."),
    row("새가족 환영","가나다, 라마바, 사아자"),row("기도회","6월 12일\n오후 8시   ·   본당"),
    row("순 모임","이번 주일\n예배 후에 함께해요."),row("MT","- 4월 3일 오전 9시반에 빌딩3에서 MT를 진행합니다.\n- RSVP 신청해 주시기 바랍니다."),
    row("감사 인사","섬겨 주셔서 감사합니다.")
  ],day).map(screenSlide).map(summarizeSlide);
  const words = s => layout(ctx,s).parts.flatMap(p=>p.positions.map(p=>p.line));
  for (const slide of deck) {
    assert.ok(usesPoster(slide,false));
    assert.ok(!usesPoster(slide,true));
    assert.ok(!usesPoster({...slide,url:"https://example.org/"},false));
    assert.ok(slideFonts(slide.theme,true).length>1);
    assert.ok(layout(ctx,slide), JSON.stringify(slide));
    assert.ok(words(slide).length >= 2);
    assert.equal(layout(ctx,{...slide,body:"가".repeat(600)}),null);
    const file = readFileSync("public/newave/slides/print/" + slide.theme + ".webp");
    assert.equal(file.toString("ascii",8,12),"WEBP");
  }
  assert.ok(words(deck[0]).includes("2028. 05. 14"));
  assert.ok(words(deck[1]).includes("예배 후"));
  assert.deepEqual(words(deck[3]),["6","12","기도회","오후 8시","본당"]);
  assert.deepEqual(words(deck[5]),["뉴웨이브 MT","4월 3일","오전 9시 30분","빌딩 3","미리 신청해 주세요"]);
  const changed = { ...deck[5],body:"5월 9일 오후 6시\n빌딩 1\n추가 안내\n신청 마감" };
  assert.equal(layout(ctx,changed),null);
  for (const n of [1,2,3,4,5]) {
    const names = ["가나","라마바","사아자차","카타","파하"].slice(0,n);
    const rows = layout(ctx,{...deck[2],body:names.join(", ")}).parts.slice(-n);
    assert.equal(new Set(rows.map(r=>r.family)).size,1);
    assert.deepEqual(rows.map(r=>r.positions[0].line),names);
  }
});
