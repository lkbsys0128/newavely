import test from "node:test";
import assert from "node:assert/strict";
import { appModuleLoader } from "./helpers/load-app-module.mjs";

const load = appModuleLoader();
const {parseMusicDocument, mergeMusicImport} = load("src/lib/worship-music-import.ts");
const {expandWorshipFlow, worshipMeasures} = load("src/lib/worship-song-flow.ts");
const {worshipSongTextFile} = load("src/lib/worship-song-export.ts");
const day = "2026-12-27";
const example = `인도: Example
| 송폼 |
1. 예시 A
Intro (4) - V1 V1 - PC - CC - Inter(8) - (KEY UP) - C2 - Bis

2. 예시 B
Intro (8) - VV - (1마디 hold) - BBBB - CCC - Outro (4)

3. 설교 후 찬양: 예시 A
Intro (4) - PC - C
| 가사 |

예시 A

Intro
Verse 1
A

A2
Pre-Chorus
Example PC
Chorus
Example C
Chorus
Example  C
Chorus 2
Second C
Bis
End

예시 B

Intro
Verse
예시 B
Line two
Bridge
Bridge text
Chorus
Last chorus`;

test("bars, group numbers, repeats and stage directions stay distinct",()=>{
  const parsed = parseMusicDocument(example);
  assert.equal(parsed.review.length,0);
  assert.equal(parsed.leader, '인도: Example');
  const [a,b,repeat]=parsed.songs;
  assert.equal(a.flow,"Intro (4) → Verse 1 → Verse 1 → Pre-Chorus → Chorus → Chorus → Interlude (8) → KEY UP → Chorus 2 → Bis");
  assert.equal(b.flow,"Intro (8) → Verse → Verse → Hold (1) → Bridge → Bridge → Bridge → Bridge → Chorus → Chorus → Chorus → Outro (4)");
  assert.equal(worshipMeasures("Interlude (8)").bars,"8");
  assert.equal(worshipMeasures("Chorus 2"),null);
  assert.equal(expandWorshipFlow(a.flow).flow,a.flow);
  assert.equal(repeat.title,"설교 후 찬양: 예시 A");
  assert.equal(repeat.flow,"Intro (4) → Pre-Chorus → Chorus");
  assert.equal(repeat.partLyrics.length,2);
  assert.equal(worshipSongTextFile(repeat,2).text,"[Pre-Chorus]\nExample PC\n\n[Chorus]\nExample C\n");
  assert.equal(b.partLyrics[0].text,"예시 B\nLine two");
  assert.equal(a.partLyrics[0].text,"A\n\nA2");
  assert.equal(worshipSongTextFile(a,0).text.split("[Verse 1]").length,3);
});

test("reject unsafe numbering and oversize forms, retain unknown cues and flag missing or conflicting groups",()=>{
  for (const text of ["",example.replace("2. 예시 B","3. 예시 B"),example.replace("| 송폼 |",""),"| 송폼 |\n1. A\n"+"C".repeat(99)]) {
    assert.equal(parseMusicDocument(text),null);
  }
  const parsed = parseMusicDocument(example.replace("Example  C","different").replace("BBBB","(cue) - BBBB"));
  assert.deepEqual([...parsed.review],[0,1,2]);
  assert.match(parsed.songs[1].flow,/\(cue\)/);
  assert.ok(!parsed.songs[0].partLyrics.some(p=>p.label==="Chorus"));
});

test("review preserves local keys, links, lyrics, and app-only songs without duplicating a repeated sync",()=>{
  const {songs}=parseMusicDocument(example);
  const item={...songs[0],key:"A",flow:"Chorus",scoreUrl:"https://example.org/a",referenceUrl:"https://example.org/b",
    partLyrics:[{label:"Chorus",text:"local"},{label:"Tag",text:"extra"}]};
  const other={...item,title:"Unlisted"};
  const result=mergeMusicImport([other,item],songs);
  assert.equal(result.retained,1);
  assert.equal(result.conflicts,1);
  assert.equal(result.songs.at(-1),other);
  for(const key of ["scoreUrl","referenceUrl","key"]) assert.equal(result.songs[0][key],item[key]);
  assert.equal(result.songs[0].partLyrics[0].text,"local");
  assert.equal(mergeMusicImport([item],songs,true).songs[0].partLyrics[0].text,"Example C");
  assert.equal(item.partLyrics[0].text,"local");
  assert.deepEqual(mergeMusicImport(result.songs,songs).songs,result.songs);
  assert.equal(mergeMusicImport([item,item],songs),null);
  assert.equal(mergeMusicImport([], [item,item]),null);
});

test("the document reader only imports one matching top-level tab and ignores archived data",async()=>{
  let tabs=[];
  const mock=appModuleLoader({mocks:{"./google-sheets":{worshipMetadataToken:async scope=>{
    assert.equal(scope,"docs");return "test";
  }}},globals:{fetch:async(url,options)=>{
    assert.equal(new URL(url).hostname,"docs.googleapis.com");
    assert.equal(new URL(url).searchParams.get("includeTabsContent"),"true");
    assert.doesNotMatch(new URL(url).searchParams.get("fields"),/childTabs/);
    assert.equal(options.cache,"no-store");
    return Response.json({tabs});
  }}});
  const {musicDocumentText}=mock("src/lib/worship-sources.ts");
  const tab={tabProperties:{title:"12/27"},documentTab:{body:{content:[
    {paragraph:{elements:[{textRun:{content:"Intro "}},{textRun:{content:"(4)\n"}}]}}
  ]}}};
  tabs=[{tabProperties:{title:"Archived"},childTabs:[tab]}, {tabProperties:{title:"2025/12/27"}}];
  assert.equal(await musicDocumentText(day),null);
  tabs.push(tab);
  assert.equal(await musicDocumentText(day),"Intro (4)");
  tabs.push(tab);
  assert.equal(await musicDocumentText(day),null);
});

test("request verifies edit rights and version before reading Docs, with no save or bulletin sync",async()=>{
  const plan={editable:true,version:7,day};
  let user=null, requests=0;
  const calls=[];
  const mock=appModuleLoader({mocks:{
    "next/cache":{}, "@/lib/bulletin-worship-sync-server":{},
    "@/lib/supabase/request-auth":{getRequestAuth:async()=>({user,supabase:{rpc:async name=>{
      calls.push(name);return {data:plan};
    }}})},
    "@/lib/worship-sources":{musicDocumentText:async()=>{requests++;return example;}},
  }});
  const {importMusicDocument:sync}=mock("src/app/worship/music-actions.ts");
  assert.equal((await sync(day,7)).error,"wwForbidden");
  user={id:"test"};
  assert.equal((await sync("2026-12-26",7)).error,"worshipMusicInvalid");
  assert.equal((await sync(day,6)).error,"worshipMusicChanged");
  plan.editable=false;
  assert.equal((await sync(day,7)).error,"wwPast");
  assert.equal(requests,0);
  plan.editable=true;
  assert.equal((await sync(day,7)).songs.length,3);
  assert.equal(requests,1);
  assert.deepEqual(calls,Array(3).fill("read_worship_music_plan"));
});
