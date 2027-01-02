import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";
import { loadTsModule } from "./load-ts-module.mjs";

const read = file => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const { youtubeId, previousVideo, bulletinVideos } = loadTsModule("../src/lib/praise-playlist.ts");

test("YouTube shares drop tracking and unrelated hosts or playlist-only links cannot become videos", () => {
  const id = "abcD_0-1234";
  for (const url of ["https://youtu.be/"+id+"?si=example", "https://music.youtube.com/watch?v="+id,
    "https://www.youtube.com/live/"+id, "https://m.youtube.com/shorts/"+id]) assert.equal(youtubeId(url,"video"),id);
  for (const host of ["youtube.com.evil.example", "evil.example@youtube.com", "youtube.com:5000", "notyoutube.com"])
    assert.equal(youtubeId("https://"+host+"/watch?v="+id,"video"),"");
  assert.equal(youtubeId("https://youtube.com/playlist?list=PLabcdefghijk","list"),"PLabcdefghijk");
  assert.equal(youtubeId("https://youtube.com/playlist?list=PLabcdefghijk","video"),"");
  assert.equal(youtubeId("http://youtu.be/"+id,"video"),"");
});

test("suggest links only for the same Sunday, visible single-song rows and exact title matches", () => {
  const day="2027-01-03";
  const row={title:"경배와 찬양",body:"Song",person:"",url:"https://youtu.be/abcD_0-1234"};
  const section={title:"예배 순서",visible:true,rows:[row,{...row,body:"A\nB"}]};
  const bulletin={event_date:day,content:{sections:[section,{...section,visible:false}]},draft_content:{sections:[section]}};
  const suggestions=bulletinVideos(day,bulletin);
  assert.equal(suggestions.length,1);
  assert.equal(previousVideo("Song",0,null,suggestions),"abcD_0-1234");
  assert.equal(previousVideo("Other",0,null,suggestions),"");
  assert.equal(previousVideo("Song",0,{tracks:[{title:"Song",videoId:""}]},suggestions),"");
  assert.equal(bulletinVideos("2027-01-10",bulletin).length,0);
  assert.equal(bulletinVideos(day,{...bulletin,published:false}).length,0);
});

test("178–179 separate member playlists from music drafts and enforce roles, stale writes, history and removal", {timeout:90000}, async () => {
  const db = new PGlite();
  const get = async (expr,params=[]) => (await db.query("select "+expr+" as value",params)).rows[0].value;
  const [admin,music,member,pending] = Array.from({length:4},()=>crypto.randomUUID());
  const login = id => db.exec("reset role; set role authenticated; set request.jwt.claim.sub='"+id+"'");
  try {
    await db.exec("create role anon; create role authenticated; create role service_role bypassrls; create schema auth;" +
      "create table auth.users(id uuid primary key,email text,raw_user_meta_data jsonb default '{}',created_at timestamptz default now());" +
      "create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;" +
      "grant usage on schema auth to anon,authenticated;");
    await db.exec(read("test/sql/storage-fixture.sql"));
    const [before,after] = read("db/schema.sql").split("-- 178_praise_playlists.sql");
    const migration=read("db/178_praise_playlists.sql");
    assert.ok(after.trim().startsWith(migration.split("end $newavely_once$;")[1].trim()));
    await db.exec(before);
    await db.exec("create schema supabase_migrations; create table supabase_migrations.schema_migrations(version text,name text,statements text[])");
    await db.exec(migration);
    for(const [i,id] of [admin,music,member,pending].entries()){
      await db.query("insert into auth.users(id) values($1)",[id]);
      await db.query("insert into members(id,auth_user_id,name,role,status) values($1,$1,$2,$3,$4)",
        [id,"Person "+i,i?"member":"admin",i===3?"new":"active"]);
    }
    const day=await get("app_private.duty_sunday()::text");
    const view=()=>get("read_praise_playlists($1)",[day]);
    const artists=()=>get("read_worship_song_artists()");
    const save=(version,ready)=>get("save_worship_music_plan($1,$2,$3,$4,'private')",
      [day,version,ready,JSON.stringify([{title:"A",key:"C",flow:"Verse",scoreUrl:"",referenceUrl:"https://example.org/private"}])]);
    const share=(version,expected=null,publish=true,links=["abcD_0-1234"])=>get("share_praise_playlist($1,$2,$3,$4,$5,$6)",
      [day,version,expected,"PLabcdefghij",JSON.stringify(links),publish]);
    for (const role of ["anon","service_role"]) {
      await db.exec("reset role; set role "+role);
      await assert.rejects(view(),/permission denied/);
      await assert.rejects(artists(),/permission denied/);
      await assert.rejects(share(1),/permission denied/);
    }
    await login(pending);
    await assert.rejects(view(),/forbidden/);
    await assert.rejects(artists(),/forbidden/);
    await login(admin);
    await db.query("select set_worship_team_assignments($1,array['music'],'{}'::text[])",[music]);
    await login(music);
    await save(0,false);
    await assert.rejects(share(1),/invalid_playlist/);
    assert.equal((await view()).selected,null);
    await save(1,true);
    const auto=(await view()).selected;
    assert.deepEqual(auto.tracks,[{title:"A",videoId:""}]);
    await assert.rejects(share(1),/changed/);
    for(const links of [[],["javascript:"],["https://example.com"],[null],[{}],["",""]])
      await assert.rejects(share(2,auto.edition,true,links),/invalid_playlist/);
    const token=await share(2,auto.edition);
    await login(member);
    await assert.rejects(share(2,token,false),/forbidden/);
    await assert.rejects(db.exec("select * from app_private.praise_playlists"),/permission denied/);
    const archive=await view();
    assert.deepEqual(archive.selected.tracks,[{title:"A",videoId:"abcD_0-1234"}]);
    assert.equal(archive.weeks.length,1);
    assert.ok(!JSON.stringify(archive).includes("private"));
    await login(music);
    await assert.rejects(share(2),/changed/);
    const changed=await share(2,token,true,[""]);
    assert.equal((await view()).weeks.length,1);
    await save(2,false);
    assert.equal((await view()).selected.edition,changed);
    await assert.rejects(share(3,token,false),/changed/);
    await share(3,changed,false);
    assert.equal((await view()).selected,null);
    assert.equal((await get("read_worship_music_plan($1)",[day])).version,3);
    await db.exec("reset role");
    assert.equal(await get("(select count(*)::int from audit_logs where action='worship.playlist.share')"),4);
    await db.query("insert into app_private.praise_playlists(sunday,plan_version,list_id,tracks) select $1::date-i*7,1,'','[]' from generate_series(1,16) i",[day]);
    const sample={title:"A",key:"D",flow:"Verse",scoreUrl:"",referenceUrl:"https://youtu.be/private0001"};
    const confirm=(v,songs,ready=true)=>get("save_worship_music_plan($1,$2,$3,$4,'private')",[day,v,ready,JSON.stringify(songs)]);
    await db.query("update app_private.praise_playlists set tracks=$1 where sunday=$2::date-7",
      [JSON.stringify([{title:"설교 후 찬양: a",videoId:"Reuse000001"}]),day]);
    await login(music);
    for(const listen of [null,{}, {artist:null},{artist:"x".repeat(81)},{videoId:"x"}, {videoId:"Reuse000001",artist:"x"}])
      await assert.rejects(confirm(3,[{...sample,listen}]),/invalid_input/);
    const set=[sample,{...sample,title:"B",listen:{artist:"밴드 & Co"}},{...sample,title:"C",listen:{videoId:"Video000001"}},
      {...sample,title:"설교 후 찬양: A",listen:{artist:""}}];
    await confirm(3,set,false);
    assert.deepEqual(await artists(),[]);
    assert.equal((await view()).selected,null);
    await confirm(4,set);
    const live=(await view()).selected;
    assert.deepEqual(live.tracks,[{title:"A",videoId:"Reuse000001"},{title:"B",artist:"밴드 & Co",videoId:""},
      {title:"C",videoId:"Video000001"},{title:"설교 후 찬양: A",videoId:""}]);
    assert.deepEqual(await artists(),[{artist:"밴드 & Co",day,songKey:"b"}]);
    await confirm(5,set);
    assert.equal((await view()).selected.edition,live.edition);
    const versions=async()=> (await get("read_worship_song_archive()")).versions;
    assert.equal((await versions()).find(v=>v.title==="B").track.artist,"밴드 & Co");
    await share(5,live.edition,true,["Other000001","","Video000001",""]);
    await confirm(5,set,false);
    await confirm(6,set);
    assert.equal((await view()).selected.tracks[0].videoId,"Other000001");
    assert.equal((await versions()).find(v=>v.title==="A").track.videoId,"Other000001");
    await login(member);
    await assert.rejects(versions(),/forbidden/);
    await assert.rejects(artists(),/forbidden/);
    const history=await get("read_praise_playlists($1,null,' A ')",[day]);
    assert.equal(history.weeks.length,2);
    assert.equal(history.weeks[0].day,day);
    assert.ok(!JSON.stringify(history).includes("private"));
    await login(music);
    await share(7,history.selected.edition,false);
    assert.equal((await versions()).find(v=>v.title==="B").track,null);
    assert.deepEqual(await artists(),[]);
    await login(member);
    const weeks=(await view()).weeks;
    assert.equal(weeks.length,13);
    const older=await get("read_praise_playlists($1,$2)",[weeks[12].day,weeks[11].day]);
    assert.equal(older.weeks.length,4);
    assert.equal(older.weeks[0].day,older.selected.day);
    await db.exec("reset role");
    await db.query("insert into app_private.worship_song_archive(day,title,musical_key,flow) select $1::date-i*7,'One song','D','Verse' from generate_series(1,2) i",[day]);
    const tracks=[
      {title:"One Song",videoId:"",artist:"Artist One"},
      {title:"설교 후 찬양: OneSong",videoId:"",artist:"Second"},
      {title:"Missing",videoId:"",artist:"No archived song"},
    ];
    await db.query("update app_private.praise_playlists set tracks=$1 where sunday=$2::date-7",[JSON.stringify(tracks),day]);
    await db.query("update app_private.praise_playlists set tracks=$1 where sunday=$2::date-14",
      [JSON.stringify([{...tracks[0],artist:"ARTIST ONE"}]),day]);
    await login(music);
    assert.deepEqual(await artists(),["Artist One","Second"].map(artist=>({artist,day:weeks[0].day,songKey:"onesong"})));

    // Upgrade in place. No existing Sunday may be published or rewritten by the migration.
    await db.exec("reset role");
    const snapshots=()=>get("(select jsonb_agg(p order by sunday) from app_private.praise_playlists p)");
    const snapshot=await snapshots();
    const upgrade=read("db/179_praise_reference_default.sql");
    assert.ok(read("db/schema.sql").split("-- 179_praise_reference_default.sql")[1].trim().startsWith(upgrade.split("end $newavely_once$;")[1].trim()));
    await db.exec(upgrade);
    assert.deepEqual(await snapshots(),snapshot);
    const {referenceVideoId, memberVideoId}=loadTsModule("../src/lib/praise-playlist.ts");
    const id="abcD_0-1234";
    const good=["https://youtu.be/"+id+"?si=private","https://www.youtube.com/watch?v="+id+"&t=25",
      "https://music.youtube.com/watch?list=test&v="+id+"#private","https://m.youtube.com/shorts/"+id,
      "https://youtube.com/live/"+id+"/","https://youtube.com/embed/"+id+"?start=1"];
    const bad=["", "https://youtube.com.evil/watch?v="+id,"http://youtu.be/"+id,"https://youtu.be/"+id+"/private",
      "https://youtube.com/watch?x=v="+id,"https://youtube.com/watch#?v="+id,"https://youtube.com/watch?v="+id+"&v="+id,
      "https://youtube.com/watch?v="+id+"b","https://youtu.be/short","https://youtube.com/playlist?list="+id,
      "https://example.org/private","https://youtube.com:5000/watch?v="+id,"https://youtube.com/watch?v=%41bcD_0-1234"];
    for (const url of [...good,...bad]) {
      const expected=good.includes(url)?id:"";
      assert.equal(referenceVideoId(url),expected,url);
      assert.deepEqual(await get("app_private.praise_link_choice($1)",[JSON.stringify({referenceUrl:url})]),{reference:expected},url);
    }
    for (const role of ["anon","authenticated","service_role"]) {
      assert.equal(await get("has_function_privilege($1,'app_private.praise_link_choice(jsonb)','execute')",[role]),false);
    }
    await db.query("update app_private.praise_playlists set tracks=$1 where sunday=$2::date-21",
      [JSON.stringify([{title:"A",videoId:"Reuse000001"},{title:"E",videoId:"Reuse000002"}]),day]);
    await login(music);
    const nextSet=[{...sample,referenceUrl:good[0]},...set.slice(1),{...sample,title:"E",referenceUrl:""}];
    const ids=[id,"","Video000001","",""];
    assert.deepEqual(nextSet.map(memberVideoId),ids);
    await confirm(7,nextSet,false);
    assert.equal((await view()).selected,null);
    await confirm(8,nextSet);
    const fresh=(await view()).selected;
    assert.deepEqual(fresh.tracks.map(t=>t.videoId),ids);
    assert.equal(fresh.tracks[1].artist,"밴드 & Co");
    assert.equal((await versions()).find(v=>v.title==="A").track.videoId,id);
    await login(member);
    assert.equal((await view()).selected.tracks[0].videoId,id);
    assert.doesNotMatch(JSON.stringify(await view()),/private|referenceUrl|scoreUrl|youtu[.]be/);
    await assert.rejects(share(9,fresh.edition,true,ids),/forbidden/);
    await login(music);
    const override=await share(9,fresh.edition,true,["Other000001",...ids.slice(1)]);
    await assert.rejects(share(9,fresh.edition,true,ids),/changed/);
    await confirm(9,nextSet,false);
    assert.equal((await view()).selected.edition,override);
    await confirm(10,nextSet);
    assert.equal((await view()).selected.tracks[0].videoId,"Other000001");
    nextSet[0].referenceUrl="https://youtu.be/Other000002?si=private";
    await confirm(11,nextSet,false);
    await confirm(12,nextSet);
    assert.equal((await view()).selected.tracks[0].videoId,"Other000002");
    nextSet[0].referenceUrl="";
    await confirm(13,nextSet);
    assert.equal((await view()).selected.tracks[0].videoId,"");
    assert.equal((await view()).selected.listId,"PLabcdefghij");
  } finally { await db.close(); }
});

test("member login accepts dated playlist links only on the app", () => {
  const { spaceReturnPath } = loadTsModule("../src/lib/member-space.ts");
  const path = "/praise?date=2027-01-03";
  assert.equal(spaceReturnPath(path),path);
  for (const invalid of ["https://example.org" + path,"/" + path, path + "&redirect=other",path + "#other"])
    assert.equal(spaceReturnPath(invalid),"/");
});

test("member reader opens the submitted playlist, video and search as distinct safe links", async () => {
  const { appModuleLoader } = await import("./helpers/load-app-module.mjs");
  const { createElement } = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const { load } = await import("cheerio");
  const { PraiseReader } = appModuleLoader({mocks:{
    "@/components/language-provider": { useLanguage: () => ({ locale:"ko", t:key=>key }) },
    "@/components/prayer-share": { PageShare: () => null },
    "@/components/page-help-button": { TitleHelp: () => null },
  }})("src/app/praise/reader.tsx");
  const day = "2027-01-03";
  const selected = {day, listId:"PLabcdefghij", tracks:[
    {title:"곡 1",videoId:"abcD_0-1234"}, {title:"설교 후 찬양: 곡 2",videoId:""},
  ]};
  const html = renderToStaticMarkup(createElement(PraiseReader,{day,current:day,archive:{selected,weeks:[]},cursor:null}));
  const $ = load(html);
  assert.equal($("a").first().attr("href"),"https://www.youtube.com/playlist?list=PLabcdefghij");
  assert.equal($("ol a[target]").eq(0).attr("href"),"https://www.youtube.com/watch?v=abcD_0-1234");
  assert.equal(new URL($("ol a[target]").eq(1).attr("href")).searchParams.get("search_query"),"곡 2 찬양");
  assert.equal($('a[rel="noopener noreferrer"]').length,3);
  assert.equal($("iframe").length,0);
});

test("server action rejects non-YouTube links and submits only IDs for the selected revision", async () => {
  const { appModuleLoader } = await import("./helpers/load-app-module.mjs");
  const calls=[];
  const {sharePraisePlaylist}=appModuleLoader({mocks:{
    "next/cache": {revalidatePath:path=>assert.ok(["/praise","/bulletin"].includes(path))},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user:{},supabase:{rpc:async (name,payload)=>{
      calls.push([name,payload]);return {data:"edition"};
    }}})},
  }})("src/app/praise/actions.ts");
  const input={day:"2027-01-03",version:2,expected:null,publish:true,playlist:"https://www.youtube.com/playlist?list=PLabcdefghij",
    videos:["https://youtu.be/abcD_0-1234?si=drop",""]};
  assert.equal((await sharePraisePlaylist({...input,videos:["https://other.example/watch?v=abcD_0-1234"]})).error,"invalid");
  assert.equal((await sharePraisePlaylist({...input,day:"2027-01-04"})).error,"invalid");
  assert.equal(calls.length,0);
  assert.equal((await sharePraisePlaylist(input)).edition,"edition");
  assert.deepEqual(JSON.parse(JSON.stringify(calls)),[["share_praise_playlist",{
    p_day:input.day,p_version:2,p_expected:null,p_list:"PLabcdefghij",p_videos:["abcD_0-1234",""],p_publish:true,
  }]]);
});

test("automatic bulletin links respect manual overrides, response slots and artist searches", () => {
  const {linkedSongs}=loadTsModule("../src/lib/praise-playlist.ts");
  const songs=[{title:"A",href:"search",search:true},{title:"B",href:"https://example.org/manual",search:false}];
  const tracks=[{title:"A",artist:"Band & Co",videoId:""},{title:"설교 후 찬양: A",videoId:"Video000001"},
    {title:"B", videoId:"Video000002"}];
  const linked=linkedSongs(songs,tracks,false);
  assert.equal(new URL(linked[0].href).searchParams.get("search_query"),"A Band & Co 찬양");
  assert.equal(linked[1].href,songs[1].href);
  assert.equal(linkedSongs(songs,tracks,true)[0].href,"https://www.youtube.com/watch?v=Video000001");
  assert.equal(linkedSongs(songs,[...tracks,{title:"A",videoId:"Video000003"}],false)[0].href,"search");
  assert.equal(linkedSongs(songs,undefined,false),songs);
});

test("copying a dated archive version carries its public video or artist without a team reference", () => {
  const {songFromArchive}=loadTsModule("../src/lib/worship-archive-setlist.ts");
  const base={title:"A",musicalKey:"D",flow:"Verse",sourceTab:null};
  for (const listen of [{videoId:"Video000001"},{artist:"Singer"},{artist:""}]) {
    const song=songFromArchive({...base,track:{title:"A",videoId:"",...listen}});
    assert.deepEqual({...song.listen},listen);
    assert.equal(song.referenceUrl,"");
  }
  assert.equal(songFromArchive(base).listen,undefined);
});

test("artist hints require normalized full titles and never overwrite explicit choices", () => {
  const {artistIndex, changeSongTitle, resolveArtists}=loadTsModule("../src/lib/worship-artist-choices.ts");
  const index=artistIndex([
    {songKey:"onesong", artist:"Only",day:"2027-01-03"},
    {songKey:"여러버전", artist:"New",day:"2027-01-03"},
    {songKey:"여러버전", artist:"Old",day:"2026-12-27"},
  ]);
  const blank={song:{title:""},id:"new"};
  const first=changeSongTitle(blank,"설교 후 찬양: Ｏne SONG");
  assert.equal(resolveArtists(first).song.listen,undefined);
  assert.equal(resolveArtists(first,index).song.listen,undefined);
  assert.equal(resolveArtists(first,index).choices[0].artist,"Only");
  assert.equal(resolveArtists({...first,intent:"artist"},index).song.listen.artist,"Only");
  const next=changeSongTitle(first,"여러 버전");
  assert.equal(resolveArtists(next,index).song.listen,undefined);
  assert.deepEqual(Array.from(resolveArtists(next,index).choices,x=>x.artist),["New","Old"]);
  assert.equal(resolveArtists(changeSongTitle(first,"one"),index).choices.length,0);
  for(const [intent,listen] of [["manual",{artist:"Direct"}],["fixed",{artist:""}],["fixed",{videoId:"Video000001"}],["fixed",undefined]]) {
    const row=changeSongTitle({...blank,intent,song:{title:"previous",listen}},"OneSong");
    assert.equal(resolveArtists(row,index).song.listen,listen);
  }
  const selected={...next,intent:"selected",song:{...next.song,listen:{artist:"Old"}}};
  assert.equal(resolveArtists(selected,index).song.listen.artist,"Old");
  assert.equal(resolveArtists(changeSongTitle(selected,"New Title"),index).song.listen,undefined);
});
