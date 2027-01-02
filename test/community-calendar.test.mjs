import test from "node:test";
import assert from "node:assert/strict";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "cheerio";
import { appModuleLoader } from "./helpers/load-app-module.mjs";
import {loadTsModule} from "./load-ts-module.mjs";
const {publicBulletinCalendarSource,mergeCommunityCalendarEvents}=loadTsModule("../src/lib/community-calendar.ts");
const {projectHomeBulletin, homeUpcomingEvents}=loadTsModule("../src/lib/community-home.ts");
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
test("a published announcement edit refreshes a single linked event in the calendar and on home", () => {
 const body = "1월 8일 저녁 6시반에 MT가 시작됩니다. RSVP를 확인해 주세요.";
 const title = "뉴웨이브 MT";
 const linked = { ...row("linked", "MT", ""), body: "1월 8-9일 MT가 진행됩니다.", person: "빌딩 2",
   schedule: { date: "2027-01-08", time: "", allDay: true, sourceId: "notice" } };
 const value = { ...snapshot([linked]), event_date: "2026-12-27" };
 const notice = row("notice", title);
 delete notice.schedule;
 value.content.sections[1].rows = [{ ...notice, body, en: { title: { source: title, value: "Newave retreat" } } }];
 const unchanged = JSON.stringify(value);
 const source = publicBulletinCalendarSource(value);
 const events = mergeCommunityCalendarEvents([], source, "2027-01-01");
 assert.equal(events.length, 1);
 assert.equal(events[0].eventDate, "2027-01-08");
 assert.equal(events[0].time, "18:30");
 assert.equal(events[0].allDay, false);
 assert.equal(events[0].title, title);
 assert.equal(events[0].description, body);
 assert.equal(source.rows[0].person, "빌딩 2");
 const home = homeUpcomingEvents([], projectHomeBulletin(value).calendar, "2026-12-27");
 assert.equal(home[0].time, "18:30");
 assert.equal(home[0].title.en, "Newave retreat");
 assert.equal(JSON.stringify(value), unchanged);

 value.content.sections[1].rows[0].body = "1월 9일 오후 7시에 시작합니다.";
 assert.equal(publicBulletinCalendarSource(value).rows[0].schedule.date, "2027-01-09");
 assert.equal(publicBulletinCalendarSource(value).rows[0].schedule.time, "19:00");
 value.content.sections[1].rows[0].body = "날짜와 시간은 추후 안내합니다.";
 assert.equal(publicBulletinCalendarSource(value).rows[0].schedule.allDay, true);
 value.content.sections[1].rows[0].body = "RSVP 마감은 1월 7일 저녁 6시반입니다.";
 assert.equal(publicBulletinCalendarSource(value).rows[0].schedule.date, "2027-01-08");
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

test("agenda links use their own date, with no private fields in links or extra sharing actions", () => {
  let locale = "ko";
  const shares = [];
  const app = appModuleLoader({ mocks: {
    "./language-provider": { useLanguage: () => ({ locale, t: key => translate(locale, key) }) },
    "@/components/prayer-share": { PageShare: props => {
      shares.push({ link: props.buildLink("https://example.org"), description: props.description, text: props.text });
      return null;
    } },
  } });
  const { translate } = app("src/lib/i18n.ts");
  const { CalendarMonthAgenda } = app("src/components/calendar-workspace.tsx");
  const entry = { id: "internal", dateKey: "2027-01-03", type: "custom", title: "Meeting", time: "14:00",
    meta: "", description: "Private details", href: "/attendance?eventId=private" };
  const events = new Map([
    [entry.dateKey, [entry, { ...entry, id: "birthday", type: "birthday", title: "Private name" }]],
    ["2027-01-10", [{ ...entry, dateKey: "2027-01-10", id: "public", bulletin: true },
      { ...entry, dateKey: "2027-01-10", id: "planned", type: "worship", isPlanned: true }]],
  ]);
  for (locale of ["ko", "en"]) {
    shares.length = 0;
    const $ = load(renderToStaticMarkup(createElement(CalendarMonthAgenda, { events, renderActions: () => null })));
    const links = $("h3 a");
    assert.equal(links.length, 2);
    [...events.keys()].forEach((date, index) => {
      const link = links.eq(index);
      assert.equal(link.attr("href"), `/calendar?date=${date}#calendar-selected-date`);
      assert.equal(link.find("time").attr("datetime"), date);
      const fullDate = new Date(date).toLocaleDateString(locale, { dateStyle: "full", timeZone: "UTC" });
      assert.equal(link.closest("[aria-labelledby]").length, 0);
      assert.equal(link.attr("aria-label"), undefined);
      assert.equal(link.find("time .visually-hidden").text(), fullDate);
      assert.equal(link.find('time > [aria-hidden="true"]').length, 2);
      assert.equal($(`[id="${link.attr("aria-describedby")}"]`).text(), translate(locale, "communityHomeOpenDate"));
    });
    assert.deepEqual(shares.map(s => s.link), [
      "https://example.org/calendar?date=2027-01-03#calendar-selected-date", "https://example.org/bulletin",
    ]);
    assert.ok(shares[0].description.includes(translate(locale, "shareInternalLink")));
    assert.equal(shares[0].text, "Meeting\n2027-01-03\n14:00");
    assert.doesNotMatch(JSON.stringify(shares), /private|eventId|attendance/i);
  }
});

test("every Sunday in the day and month agendas uses Newave's Seattle time without duplicate services", () => {
  let locale = "ko";
  const language = { useLanguage: () => ({ locale, t: key => translate(locale, key) }) };
  const childrenOnly = ({children}) => children;
  const app = appModuleLoader({ mocks: {
    "@/app/actions": { createCalendarEvent() {}, updateCalendarEvent() {}, deleteCalendarEvent() {} },
    "@/components/language-provider": language, "./language-provider": language,
    "@/components/page-views": { PageView: childrenOnly, PageViews: childrenOnly },
    "@/components/page-help-button": { TitleHelp: () => null },
    "@/components/prayer-share": { PageShare: () => null },
  } });
  const { translate } = app("src/lib/i18n.ts");
  const { CalendarPageContent } = app("src/components/dashboard.tsx");
  const worship = row("w", "Newave Sunday Worship");
  worship.schedule.date = "2027-01-17";
  const event = (eventDate, title, description) => ({...manual(title, description), id: title, eventDate});
  const render = () => load(renderToStaticMarkup(createElement(CalendarPageContent, {
    today: "2027-01-03", user: {role: "admin"}, members: [], groups: [],
    attendanceEvents: [{id: "linked", title: "주일 예배", eventDate: "2027-01-03"}],
    calendarEvents: [event("2027-01-03", "저녁 모임", "18:00"), event("2027-01-03", "오전 모임", "10:00"),
      event("2027-01-10", "뉴웨이브 주일 예배"), event("2027-01-17", "주일 예배")],
    bulletinCalendar: {date: "2027-01-17", rows: [worship]},
  })));
  const ko = render();
  assert.deepEqual(ko("#calendar-month li [data-kind] + span").map((_, el) => ko(el).children().first().text()).get(),
    ["오전 모임", "뉴웨이브 주일 예배", "저녁 모임"]);
  assert.equal(ko('#calendar-month a[href="/attendance?eventId=linked"]').length, 1);
  locale = "en";
  const en = render();
  for (const [$, title, time] of [[ko, "뉴웨이브 주일 예배", "오후 2시"], [en, "Newave Sunday Worship", "2 PM"]]) {
    const services = $("#calendar-list li [data-kind] + span").filter((_, el) => $(el).children().first().text() === title);
    assert.equal(services.length, 5);
    services.each((_, el) => assert.ok($(el).children().last().text().startsWith(time + " · ")));
  }
});
