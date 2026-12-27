"use client";

import { useRef } from "react";
import type { AnnouncementRow, WeekAnnouncements } from "@/lib/announcements";
import { WeeklyAnnouncementsEditor } from "../../announcements/weekly-announcements-editor";
import css from "../../announcements/announcements.module.css";

const current="2026-12-27";
const example=(title:string,body:string,phase:AnnouncementRow["phase"]="start"):AnnouncementRow=>({title,body,phase,url:"",category:""});
const sample=[
  example("예배 환영","오늘 함께 예배드리는 모든 분을 환영합니다."),
  example("새가족 안내","예배 후 안내 데스크에서 만나요. 처음 오신 분들께 공동체를 소개해 드립니다."),
  example("연말 감사 모임","한 해를 돌아보며 감사한 일을 나눕니다.\n예배를 마치고 소예배실로 와 주세요."),
  example("순모임","각 순별로 모여 주세요.","end"),
];
export function ReviewDemo({day,view}:{day:string;view:string}) {
  const initial:WeekAnnouncements={day,editor:view!=="reader" && day>=current,approver:(view==="owner" || view==="pastor") && day===current,
    approved:false,approvedAt:null,rows:day===current?sample:[],revision:day===current?1:0,source:day===current?"app":null};
  const saved=useRef(initial);
  return <div className={css.page}><WeeklyAnnouncementsEditor initial={initial} currentDay={current} maxDay="2027-01-03"
    preview={{
      href:date=>"/worship/preview/announcements?role="+view+"&date="+date,
      search:async()=>({data:{editor:true,templates:[{id:"example",revision:1,archive_row:null,row_data:sample[1]}]}}),
      run:async input=>{
        const next={...saved.current,revision:input.revision+1};
        saved.current=input.action==="approve" ? {...next,approved:true,approvedAt:new Date().toISOString()}
          : {...next,approved:false,source:input.action==="save"?"app":"sheet",rows:input.action==="save"?input.rows:sample};
        return {data:saved.current,message:input.action==="approve"?"adsApprovalRecorded":"adsSaved"};
      },
    }}/></div>;
}
