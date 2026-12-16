import { notFound } from "next/navigation";
import type { Task, Week } from "@/lib/weekly-worship";
import { WorshipBoard } from "../worship-board";

export const dynamic = "force-dynamic";
export const metadata = { robots:{index:false, follow:false} };

export default async function Preview({ searchParams }: {searchParams:Promise<{view?:string}>}) {
  if (process.env.NODE_ENV !== "development" && process.env.VERCEL_ENV !== "preview") notFound();
  const sample = (state:Task["state"], assignee:string, time:string, note=""):Task => ({
    state, assignee, revision:1, at:"2026-12-19T"+time+":00-08:00", who:assignee, note,
  });
  const week:Week = {
    day:"2026-12-20", editor:(await searchParams).view!=="read",
    canImport:true, sermon:"ready", bulletin:"draft", checked:"2026-12-19T21:00:00-08:00",
    materials:{tab:"sample",sermonZip:"sample",count:6,digest:"sample"},
    basis:{ads:"sample",bulletin:"sample",adSlides:"sample",script:"sample"},
    tasks:{
      sermon:sample("done","김하늘","14:12"),
      music:sample("done","이하람","20:32","마지막 곡은 결단찬양으로 진행합니다."),
      ads:{...sample("done","박지안","21:15","성탄 예배 시간 확인했습니다."),basis:"sample"},
      sermonSlides:sample("done","최시온","19:10"),
      adSlides:sample("working","최시온","18:28"),
      bulletin:sample("review","한서준","20:10"),
      script:sample("todo","정유진","14:05"),
    },
  };
  return <main className="main-content"><WorshipBoard initial={week} current={week.day} preview /></main>;
}
