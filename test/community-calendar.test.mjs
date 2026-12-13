import test from "node:test";
import assert from "node:assert/strict";
import {loadTsModule} from "./load-ts-module.mjs";
const {publicBulletinCalendarSource,mergeCommunityCalendarEvents}=loadTsModule("../src/lib/community-calendar.ts");
const titles=["예배 순서","광고","말씀노트","캘린더","섬기는 사람들"];
const row=(id,title="성탄 예배",time="14:00")=>({id,title,body:"함께 예배드립니다",person:"",url:"",image:"",standing:false,schedule:{date:"2026-12-25",time,allDay:false,sourceId:""}});
const snapshot=rows=>({event_date:"2026-12-13",published:true,content:{time:"14:00",sections:titles.map(title=>({title,visible:true,rows:title==="캘린더"?rows:[]}))}});
const manual=(title,description="")=>({id:"manual",eventDate:"2026-12-25",title,description,eventType:"event",createdByName:"",createdAt:"",updatedAt:""});
test("calendar uses only public content and excludes hidden sections and drafts",()=>{
 const value=snapshot([row("one")]);value.draft_content=snapshot([row("private","비공개")]).content;
 assert.equal(publicBulletinCalendarSource(value).rows[0].title,"성탄 예배");
 value.content.sections=value.content.sections.filter(s=>s.title!=="캘린더");assert.equal(publicBulletinCalendarSource(value).rows.length,0);
 assert.equal(publicBulletinCalendarSource({...value,published:false}),null);
 assert.equal(publicBulletinCalendarSource({...value,event_date:"2026-02-30"}),null);
 assert.equal(publicBulletinCalendarSource({...value,content:null}),null);
});
test("calendar merges bulletin and manual duplicates without changing stored records",()=>{
 const source=publicBulletinCalendarSource(snapshot([row("a"),row("b","성탄예배"),row("c","성탄 예배","")]));
 const events=[manual("성탄예배")];const before=JSON.stringify(events);
 const result=mergeCommunityCalendarEvents(events,source,"2026-12-01");
 assert.equal(result.length,1);assert.equal(result[0].time,"14:00");assert.equal(result[0].bulletin,true);assert.equal(result[0].manual.id,"manual");assert.equal(JSON.stringify(events),before);
 assert.equal(mergeCommunityCalendarEvents(events,source,"2027-01-01").length,0);
});
test("different scheduled times remain distinct and are sorted",()=>{
 const source=publicBulletinCalendarSource(snapshot([row("pm","기도회","20:00"),row("am","기도회","06:00"),row("generic","기도회","")]));
 assert.deepEqual(Array.from(mergeCommunityCalendarEvents([],source,"2026-12-01"),e=>e.time),["06:00","20:00"]);
});
test("calendar respects current translations and preserves worship identity",()=>{
 const worship=row("w","주일 예배");worship.en={title:{source:worship.title,value:"Sunday worship"}};
 const source=publicBulletinCalendarSource(snapshot([worship]));
 const event=mergeCommunityCalendarEvents([],source,"2026-12-01","en")[0];assert.equal(event.title,"Sunday worship");assert.equal(event.isSundayWorship,true);
 worship.en.title.source="old";assert.equal(mergeCommunityCalendarEvents([],publicBulletinCalendarSource(snapshot([worship])),"2026-12-01","en")[0].title,"주일 예배");
});
test("unsafe links invalidate the public projection and missing sources preserve manual events",()=>{
 const bad=row("bad");bad.url="javascript:alert(1)";assert.equal(publicBulletinCalendarSource(snapshot([bad])),null);
 assert.equal(mergeCommunityCalendarEvents([manual("공동체 모임")],null,"2026-12-01").length,1);
});
