import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import ts from "typescript";

function run(file, values) {
  const source = readFileSync("src/app/worship/announcements/" + file + ".ts", "utf8");
  const js = ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS}}).outputText;
  const out = {};
  new Function("exports","require","process",js)(out,()=>values,values);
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
  const {pngZip}=run("slide-files",{});
  const data=Uint8Array.of(1,2,3).buffer;
  const bytes=await pngZip([{name:"01_안내.png",data},{name:"02_환영.png",data}]).arrayBuffer();
  const v=new DataView(bytes);
  assert.equal(v.getUint32(0,true),0x04034b50);
  assert.equal(v.getUint16(6,true),0x800);
  assert.equal(v.getUint16(v.byteLength-12,true),2);
  assert.equal(v.getUint32(v.getUint32(v.byteLength-6,true),true),0x02014b50);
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
    assert.deepEqual(layout(ctx,slide).copy.lines,["첫 줄","둘째 줄"]);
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
