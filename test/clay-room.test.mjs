import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load as html } from "cheerio";
import { PGlite } from "@electric-sql/pglite";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import { migrationGuard } from "../scripts/migration-guard.mjs";

const id = n => "00000000-0000-4000-8000-" + String(n).padStart(12,"0");
const read = path => readFileSync(path,"utf8");

test("private daily clay gifts survive rechecks, layout restores and week boundaries", async () => {
  const db = new PGlite();
  try {
    const filename = "170_postcard_challenge.sql";
    const schema = read("db/schema.sql");
    const sql = read("db/" + filename).slice(migrationGuard(filename).length);
    assert.ok(schema.includes(sql));
    const actor = schema.slice(schema.indexOf("create function app_private.space_actor("),schema.indexOf("create function public.my_sermon_notes("));
    await db.exec(`create role anon; create role authenticated; create role service_role bypassrls;
      create schema app_private; create schema auth;
      create table auth.users(id uuid primary key);
      create table public.members(id uuid primary key, auth_user_id uuid, status text, email text);
      create table public.deleted_auth_users(auth_user_id uuid);
      create table app_private.space_policy(enabled boolean);
      insert into app_private.space_policy values(true);
      create function auth.uid() returns uuid language sql stable as $$ select current_setting('fixture.uid')::uuid $$;
      insert into auth.users values ('${id(1)}'),('${id(2)}');
      insert into public.members values ('${id(11)}','${id(1)}','active','a'),('${id(12)}','${id(2)}','care','b');
      ${actor}`);
    // Control Seattle midnight independently of the runner's timezone.
    await db.exec(sql.replaceAll("clock_timestamp()", "current_setting('fixture.clock')::timestamptz"));
    const as = async (n, clock) => db.exec(`reset role; set role authenticated;
      set fixture.uid='${id(n)}';set fixture.clock='${clock}';`);
    const call = async (statement, values) => (await db.query("select public." + statement + " v",values)).rows[0].v;
    const check = (day, done, n = 1, member = n+10, seed = null) => call("my_postcard_challenge($1,$2,$3,$4,$5)",[id(n),id(member),day,done,seed]);
    const file = "176_clay_room.sql";
    const body = read("db/" + file).slice(migrationGuard(file).length);
    assert.ok(schema.includes(body));
    await db.exec(body.replaceAll("clock_timestamp()", "current_setting('fixture.clock')::timestamptz"));
    const room = (args = { action: "read" }, n = 1) => call("my_clay_room($1,$2,$3)", [id(n),id(n+10),args]);
    const day = "2027-01-09";
    const claim = { action:"claim", item:149, revision:0, day };
    await as(1,day+" 20:00Z");
    for (const table of ["clay_grants","clay_rooms"]) {
      await assert.rejects(db.exec("select * from app_private."+table), /permission denied/);
    }
    assert.equal((await room()).eligible,false);
    assert.equal(await room(claim),null);
    await check(day,true,1,11,"apple");
    assert.equal((await room()).eligible,true);
    for (const item of [-1,150,0.5,"5",null]) assert.equal(await room({...claim,item}),null);
    assert.deepEqual((await room(claim)).owned,[149]);
    await check(day,false);
    await check(day,true,1,11,"apple");
    assert.equal((await room()).eligible,false);
    assert.equal((await room(claim)).error,"changed");
    assert.equal(await room({...claim,revision:1,item:1}),null);
    const spot = [149,4,200,900,false];
    const save = { action:"save",day,revision:1,layout:[spot] };
    for (const layout of [[spot,spot],[[1,4,200,100,false]],[[149,5,500,300,true]],[[149,1,1,1001,true]],[[149,2,0,0,"false"]]]) {
      assert.equal(await room({...save,layout}), null);
    }
    assert.deepEqual((await room(save)).layout,[spot]);
    assert.equal((await room(save)).error,"changed");
    await as(2,day+" 20:00Z");
    await assert.rejects(room(),/unavailable/);
    assert.deepEqual((await room(undefined,2)).owned,[]);
    await as(1,"2027-01-10 07:59Z");
    assert.equal((await room()).claimed,true);
    await as(1,"2027-01-10 08:00Z");
    await check("2027-01-10",true);
    assert.equal((await room()).eligible,false);
    assert.equal(await room({...claim,day:"2027-01-10",revision:2,item:2}),null);
    await as(1,"2027-01-11 08:00Z");
    await check("2027-01-11",true);
    const monday = {...claim,day:"2027-01-11",revision:2};
    assert.equal(await room(monday),null);
    assert.deepEqual((await room({...monday,item:2})).owned,[149,2]);
    const restore = {action:"restore",day:monday.day,revision:3};
    assert.deepEqual((await room(restore)).layout,[]);
    const again = await room({...restore,revision:4});
    assert.deepEqual(again.owned,[149,2]);
    assert.deepEqual(again.layout,[spot]);
    assert.equal(again.restores,2);
    // An independent account chooses in reverse order over 25 Seattle weeks.
    for (let i=0;i<150;i++) {
      const date = new Date(Date.UTC(2027,0,11+i+Math.floor(i/6))).toISOString().slice(0,10);
      await as(2,date+" 20:00Z");
      const marked = await check(date,true,2,12,i === 0 ? "cherry" : null);
      assert.equal(marked.error,undefined);
      const grant = await room({action:"claim",day:date,revision:i,item:149-i},2);
      assert.ok(grant,date);
      assert.equal(grant.owned.length,i+1);
      assert.equal(grant.owned.at(-1),149-i);
      assert.equal(grant.eligible,false);
    }
    await as(2,"2027-07-05 20:00Z");
    await check("2027-07-05",true,2);
    assert.equal((await room(undefined,2)).eligible,false);
    assert.equal(new Set((await room(undefined,2)).owned).size,150);
    await as(1,"2027-07-05 20:00Z");
    assert.deepEqual((await room()).owned,[149,2]);
    assert.deepEqual((await room()).layout,[spot]);
    await db.exec("reset role; update public.members set status='new'; set role authenticated");
    await assert.rejects(room(),/unavailable/);
    await db.exec("reset role; set role anon");
    await assert.rejects(room(),/permission denied/);
  } finally { await db.close(); }
});

test("every clay item is available regardless of order and all 25 pairs are collectible", () => {
  const { gifts, stories, order, found } = appModuleLoader()("src/components/clay/catalog.ts");
  assert.equal(stories.length,25);
  assert.equal(gifts.length,150);
  assert.deepEqual([...order].sort((a,b)=>a-b),Array.from({length:150},(_,i)=>i));
  assert.equal(new Set(stories.flatMap(s=>s.pair)).size,50);
  for (const [n,story] of stories.entries()) {
    assert.ok(story.summary && story.reflection && story.ref && story.copy && story.question);
    assert.equal(found(n, [story.pair[0]]),false);
    assert.equal(found(n, [...story.pair].reverse()),true);
  }
  for (const [i,g] of gifts.entries()) {
    assert.equal(g.id,i);
    const [x,y,w,h]=g.box;
    assert.ok(x>=0 && y>=0 && w>0 && h>0 && x+w<=1374 && y+h<=1145);
  }
});

test("placed gifts keep their individual proportions, layering and bounds on a 3:2 lawn", () => {
  const load = appModuleLoader();
  const { gifts } = load("src/components/clay/catalog.ts");
  const { footprints, place, depth, nearby } = load("src/components/clay/placement.ts");
  for (const { id, extent, box: [, , w, h] } of gifts) {
    const { width, height } = footprints[id];
    assert.ok(extent > 0 && extent < 50);
    assert.ok(Math.abs(1.5 * width / height - w / h) < 1e-9);
    assert.ok(Math.abs(Math.max(width, height / 1.5) - extent * 10) < 1e-9);
    assert.deepEqual([...place(id, 4, 500, 500, true)], [id, 4, 500, 500, true]);
    const oldX = Math.ceil(width / 2) + 6;
    const oldY = 1000 - Math.ceil(height / 2) - 6;
    assert.deepEqual([...place(id,0,oldX,oldY,true)], [id,0,oldX,oldY,true]);
    for (const dx of [-100, 1100]) for (const dy of [-100, 1100]) {
      const spot = place(id, 2, dx, dy, false);
      const [, , x, y] = spot;
      const side = dx < 0 ? x : 1000-x;
      const end = dy < 0 ? y : 1000-y;
      assert.ok(side >= 0 && side < width / 2 && width / 2 - side <= 80);
      assert.ok(end >= 0 && end < height / 2 && height / 2 - end <= 120);
      assert.deepEqual(place(...spot), spot);
      assert.equal(nearby([spot],x,y,{width:290,height:193}),spot);
    }
  }
  for (const [small, large] of [[0,2],[2,5],[5,1],[1,149],[8,32],[5,35]]) {
    assert.ok(gifts[small].extent < gifts[large].extent);
  }
  assert.ok(depth(place(4,0,500,700,false)) < depth(place(5,0,500,550,false)));
  const lantern = place(0,0,500,500,false);
  const rabbit = place(8,0,610,500,false);
  const mobile = {width: 300, height: 200};
  assert.equal(nearby([lantern,rabbit], 550, 500, mobile), lantern);
  assert.equal(nearby([lantern,rabbit], 560, 500, mobile), rabbit);
  assert.equal(nearby([lantern,rabbit], 400, 500, mobile), undefined);
});

test("gift frames vary by kind and aspect without masking placed artwork", () => {
  const load = appModuleLoader();
  const { gifts } = load("src/components/clay/catalog.ts");
  const { GiftFrame } = load("src/components/clay/art.tsx");
  const frames = gifts.map(({id}) => {
    const el = html(renderToStaticMarkup(createElement(GiftFrame,{id})))("[data-frame]");
    assert.equal(el.attr("aria-hidden"),"true");
    assert.equal(el.children().length,1);
    return el.attr("data-frame");
  });
  assert.deepEqual([...new Set(frames)].sort(),["arch","gable","leaf","medallion","oval","tall","wide"]);
  assert.deepEqual([frames[5],frames[2],frames[1],frames[149]],["arch","oval","leaf","gable"]);
});

const roomStyles = { __esModule: true, default: { lawn: "lawn" } };

test("the lawn clips artwork and selection shadows at its frame", () => {
  const styles = read("src/components/clay/room.module.css");
  assert.match(styles, /(?:^|\n)\.lawn\s*\{[^}]*overflow:\s*clip;/);
});

test("card preview mirrors just the current scene without editor state, private data or a public card change", () => {
  const language = { useLanguage: () => ({ locale: "ko", t: key => key }) };
  const load = appModuleLoader({ mocks: {
    "./room.module.css": roomStyles,
    "./language-provider": language,
    "../language-provider": language,
    "./member-avatar": { MemberAvatar: () => null },
  } });
  const { Garden } = load("src/components/clay/garden.tsx");
  const { MemberCardContent } = load("src/components/member-card.tsx");
  const layout = [[5,0,470,610,true],[2,1,200,300,false]];
  function render(overrides) {
    return html(renderToStaticMarkup(createElement(Garden, {
      en:false, card:true, owned:[5,2,0], zone:0, selected:5, saved:[], layout, changed:true, ...overrides,
    })));
  }
  const preview = render({});
  const picture = preview(".profile-card [role=img]");
  assert.equal(picture.next().is("header"), true);
  const spill = render({layout:[[0,0,0,1000,true]]});
  const lawn = spill(".profile-card [role=img]");
  const editor = spill("[data-zone][role=group]");
  assert.equal(lawn.attr("class"), editor.attr("class"));
  assert.equal(lawn.attr("class"), "lawn");
  assert.equal(lawn.is("[data-zone]"), true);
  assert.match(lawn.children().attr("style"), /left:0%;top:100%/);
  assert.equal(lawn.children().attr("style"),spill("[data-piece='0']").attr("style"));
  assert.equal(spill("[data-zone] [data-frame]").length,0);
  assert.equal(spill("button [data-frame]").length,3);
  const corner = render({layout: [[0,0,150,935,false]]});
  assert.equal(corner(".profile-card [role=img] > span").attr("style"), corner("[data-piece='0']").attr("style"));
  assert.equal(picture.attr("aria-label"), "목자의 언덕, 다윗");
  assert.equal(picture.children().length, 1);
  assert.equal(picture.children().attr("style"), preview("[data-piece='5']").attr("style"));
  assert.equal(picture.find("[data-piece],[data-selected=true],button").length, 0);
  assert.equal(preview(".profile-card dd").length, 2);
  assert.equal(render({zone:1})(".profile-card [role=img]").attr("aria-label"), "약속의 들판, 아기 양");
  assert.equal(render({zone:2})(".profile-card [role=img]").children().length, 0);
  assert.equal(render({card:false})(".profile-card").length, 0);
  const owner = render({memberId:id(11)});
  assert.doesNotMatch(owner(".profile-card").text(), /김하늘|올리브순/);
  assert.equal(owner(".profile-card [role=status]").text(), "cardLoading");
  const normal = html(renderToStaticMarkup(createElement(MemberCardContent, {
    name:"Member", profile:{name:"Member", ministries:[], group:null, message:"Hello"},
  })));
  assert.equal(normal("[role=img], [data-zone], header small").length, 0);
  assert.equal(normal(".profile-card-note p").text(), "Hello");
});

test("room cannot accept forged grants, practice status, layout shapes or another identity", async t => {
  const keys=["VERCEL_ENV","ROLE_LAB_ENABLED","NODE_ENV"];
  const orig=keys.map(k=>process.env[k]);
  t.after(()=>keys.forEach((k,i)=>{if(orig[i]===undefined) delete process.env[k]; else process.env[k]=orig[i];}));
  process.env.NODE_ENV="production";
  process.env.VERCEL_ENV="preview";
  process.env.ROLE_LAB_ENABLED="false";
  const actor={account:id(1),member:id(11)};
  const calls=[];
  const load=appModuleLoader({mocks:{
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{rpc:async (name,args)=>{
      calls.push([name,args]); return {data:{ok:true}};
    }}})},
    "@/lib/supabase/member-space":{spaceEnabled:true,readViewer:async()=>actor},
    "@/lib/supabase/env":{hasSupabaseEnv:()=>true},
  }});
  const {POST}=load("src/app/api/member-space/route.ts");
  const send=(args,account=actor.account)=>POST(new Request("https://app.test/api/member-space",{
    method:"POST",headers:{"content-type":"application/json","x-newavely":"member"},
    body:JSON.stringify({...actor,account,op:"clay_room",args}),
  }));
  const stamp={revision:0,day:"2027-01-04"};
  const read={action:"read"};
  const claim={...stamp,action:"claim",item:149};
  for(const input of [{...read,owned:[2]},{...claim,eligible:true},{...claim,item:150},
    {...claim,day:"fake"},{...stamp,action:"save",layout:[[1,0,5,3,8]]}]) {
    assert.equal((await send(input)).status,403);
  }
  assert.equal((await send(claim,id(2))).status,403);
  assert.equal(calls.length,0);
  assert.equal((await send(read)).headers.get("cache-control"),"private, no-store");
  assert.equal((await send(claim)).status,200);
  assert.deepEqual(structuredClone(calls[1]),["my_clay_room",{expected_account:id(1),expected_member:id(11),args:claim}]);
  process.env.VERCEL_ENV="production";
  assert.equal((await send(read)).status,200);
  assert.equal((await send(claim)).status,200);
  assert.equal((await send(read,id(2))).status,403);
  assert.equal((await send(claim,id(2))).status,403);
  process.env.VERCEL_ENV="preview";
  process.env.ROLE_LAB_ENABLED="true";
  assert.equal((await send(read)).status,403);
  assert.equal((await send(claim)).status,403);
  assert.equal(calls.length,4);
});

test("production room routes only mount the signed-in member's own private room", async () => {
  const owner = { account:id(1), member:id(11) };
  const PrivateRoom = () => null;
  const AppPageGate = () => null;
  async function open(room, viewer, enabled = true, lab = false) {
    const load = appModuleLoader({
      globals:{ process:{env:{NODE_ENV:"production", VERCEL_ENV:"production", ROLE_LAB_ENABLED:String(lab)}} },
      mocks:{
        "@/components/language-provider":{}, "@/components/page-help-button":{},
        "@/components/app-page-gate":{AppPageGate}, "@/components/account-withdrawal":{},
        "@/components/member-detail":{}, "@/lib/account-withdrawal":{},
        "@/lib/app-page-data":{getAppPageData:async()=>({status:"guest"})},
        "@/lib/supabase/member-space":{spaceEnabled:enabled,spaceViewer:async()=>viewer},
        "@/components/clay/collection":{PrivateRoom},
      },
    });
    return load("src/app/profile/page.tsx").default({searchParams:Promise.resolve({room,member:id(12)})});
  }
  for (const route of ["garden","gifts"]) {
    const room = await open(route, owner);
    assert.equal(room.type,PrivateRoom);
    assert.equal(room.props.actor,owner);
    assert.equal(room.props.garden,route==="garden");
  }
  for (const args of [["garden","guest"],["gifts","pending"],["garden",owner,false],["garden",owner,true,true],["other",owner]]) {
    assert.equal((await open(...args)).type,AppPageGate);
  }
});

test("the profile cover shows the first furnished area, without exposing the inventory or editing controls", () => {
  const load = appModuleLoader({ mocks: {
    "../language-provider": { useLanguage: () => ({ locale:"ko" }) },
    "./room.module.css": roomStyles,
    "../member-space/common": {},
  } });
  const { SavedRoomCover, firstFurnishedZone } = load("src/components/clay/room-cover.tsx");
  function cover(layout) {
    return html(renderToStaticMarkup(createElement(SavedRoomCover, {layout})));
  }
  const empty = cover([]);
  assert.equal(empty("[data-zone]").attr("data-zone"),"0");
  assert.equal(empty("[role=img]>span").length,0);
  const layout = [[5,4,330,520,false],[2,2,510,550,false],[0,2,0,1000,true]];
  assert.equal(firstFurnishedZone(layout),2);
  const saved = cover(layout);
  assert.equal(saved("[data-zone]").attr("data-zone"),"2");
  assert.equal(saved("[role=img]").attr("aria-label"),"왕의 정원, 아기 양, 등불");
  assert.equal(saved("[role=img] > span").length,2);
  assert.equal(saved("[data-zone][role=img]").attr("class"),"lawn");
  assert.match(saved("[role=img]>span").last().attr("style"), /left:0%;top:100%/);
  assert.equal(saved("[data-piece],[data-frame],button").length,0);
  assert.equal(firstFurnishedZone([...layout,[1,0,430,610,false]]),0);
});

test("only the linked owner receives a private profile cover, independently of staff privileges", async () => {
  const me = {id:id(1),email:"fixture@example.test",role:"admin"};
  const PrivateProfileCover = () => null;
  async function render(status, authUserId=me.id, enabled=true, lab=false) {
    const member = {id:id(11),authUserId,email:me.email,status};
    const ready = {status:"ready",members:[member],user:me};
    const load = appModuleLoader({
      globals:{process:{env:{ROLE_LAB_ENABLED:String(lab)}}},
      mocks:{
        "@/components/language-provider":{}, "@/components/page-help-button":{},
        "@/components/app-page-gate":{AppPageGate:()=>null},
        "@/components/account-withdrawal":{AccountWithdrawalPanel:()=>null},
        "@/components/clay/room-cover":{PrivateProfileCover},
        "@/components/member-detail":{MemberDetailPageContent:()=>null},
        "@/lib/account-withdrawal":{withdrawalRequestSchema:{nullable:()=>({safeParse:()=>({success:true})})}},
        "@/lib/app-page-data":{getAppPageData:async()=>ready},
        "@/lib/supabase/member-space":{spaceEnabled:enabled},
        "@/lib/supabase/request-auth":{getRequestAuth:async()=>({supabase:{rpc:async()=>({data:null})}})},
      },
    });
    const gate = await load("src/app/profile/page.tsx").default({searchParams:Promise.resolve({})});
    return gate.props.children(ready).props.roomCover;
  }
  for(const status of ["active","care"]) {
    const cover = await render(status);
    assert.equal(cover.type,PrivateProfileCover);
    assert.deepEqual(structuredClone(cover.props.actor),{account:me.id,member:id(11)});
  }
  for(const params of [["new"],["inactive"],["active",null],["active",id(2)],["active",me.id,false],["active",me.id,true,true]]) {
    assert.equal(await render(...params),null);
  }
});
