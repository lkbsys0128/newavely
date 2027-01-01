import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { appModuleLoader } from "./load-app-module.mjs";
import { loadTsModule } from "../load-ts-module.mjs";

const { indexAttendance } = loadTsModule("../src/lib/attendance-index.ts");

export const roles = ["owner", "admin", "leader", "staff", "assistant", "welcome", "member"];

export function attendanceFixture({ role = "admin", size = 12, weeks = 4, global = true, selected = true } = {}) {
  const groups = Array.from({length:4}, (_, i) => ({id:`g${i}`,name:`Group ${i}`,leaderMemberId:i === 0 ? "m0" : null,leaderName:""}));
  groups.push({id:"leaders",name:"공동체 리더",leaderMemberId:null,leaderName:""});
  const events = Array.from({length:weeks}, (_, i) => {
    const day = new Date("2026-12-06T12:00:00Z"); day.setUTCDate(day.getUTCDate() - i * 7);
    return ["주일 예배","순모임"].map((title, j) => ({id:`e${i}-${j}`,eventDate:day.toISOString().slice(0,10),title}));
  }).flat();
  const members = Array.from({length:size}, (_, i) => ({
    id:`m${i}`,authUserId:i === 0 ? "viewer" : null,name:`Synthetic ${i}`,displayName:`Synthetic ${i}`,
    phone:"",email:`m${i}@example.test`,address:"",baptismStatus:"",notes:"",careFollowups:[],
    groupId:i % 9 === 8 ? null : groups[i % 5].id,groupName:groups[i % 5].name,
    role:i === 0 ? role : "member",status:i % 11 === 10 ? "inactive" : i % 7 === 6 ? "care" : "active",
    customFields:i % 5 === 4 ? {community_leader_role:"team_leader"} : {},present:i % 3 === 0,
    attendanceHistory:events.map((event, j) => ({eventId:event.id,eventDate:event.eventDate,title:event.title,
      status:["present","excused","absent"][(i+j)%3],note:"",excuseStartDate:"",excuseEndDate:""})),
  }));
  const attendance = {
    activeMemberCount:99,currentPresentCount:77,currentExcusedCount:2,currentAbsentCount:20,currentAttendanceRate:78,
    groupAttendanceStats:[{id:"global",name:"Global-only summary",presentCount:77,totalCount:99,rate:78}],
    unassigned:{id:"unassigned",name:"Unassigned",presentCount:0,totalCount:0,rate:0},
    eventTrend:events.map(event=>({...event,presentCount:77,rate:78})),aggregateGroupStats:[],
    eventGroupTrend:events.map(event=>({eventId:event.id,eventDate:event.eventDate,eventType:event.title,
      groupId:"g0",groupName:"Global-only summary",totalCount:99,presentCount:77,excusedCount:2,rate:78})),
    dailyGroupTrend:[],dailyTotals:[],
  };
  return {user:{id:"viewer",name:"Synthetic viewer",email:"m0@example.test",role},members,groups,
    attendanceDate:selected ? "2026-12-06" : "2027-01-03",attendanceTitle:"주일 예배",
    attendanceEventId:selected ? events[0]?.id : undefined,attendanceEvents:events,
    globalStats:global ? {attendance} : undefined,
    attendanceExtraCounts:[{eventDate:"2026-12-06",visitorCount:3,newFamilyCount:2,note:""}],
  };
}

export function attendanceRenderer(source, { locale = "ko", query = "", onIndex = () => {} } = {}) {
  const action = async () => { throw new Error("Synthetic render must not call a server action"); };
  const load = appModuleLoader({
    read: file => file.endsWith("/src/components/dashboard.tsx") && source ? source : readFileSync(file,"utf8"),
    mocks: {
      "@/app/actions":new Proxy({}, {get:()=>action}),
      "next/link":{__esModule:true,default:({children,href,className})=>React.createElement("a",{className,href},children)},
      "next/navigation":{useSearchParams:()=>new URLSearchParams(query),useRouter:()=>({refresh:action,push:action})},
      "@/components/language-provider":{useLanguage:()=>({locale,t:key=>key})},
      "@/lib/attendance-index":{indexAttendance:members=>{
        onIndex(members);
        return indexAttendance(members);
      }},
    },
  });
  const { AttendanceManager } = load("src/components/dashboard.tsx");
  return props => renderToStaticMarkup(React.createElement(AttendanceManager,props));
}
