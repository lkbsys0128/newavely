import { redirect } from "next/navigation";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { isSunday } from "@/lib/weekly-worship";
import { LocalizedText } from "@/components/language-provider";
import { worshipAction } from "./actions";
import { WorshipBoard } from "./worship-board";

export const dynamic = "force-dynamic";
export const metadata = { robots: {index:false,follow:false} };

export default async function Page({searchParams}:{searchParams:Promise<{date?:string}>}) {
  const {date}=await searchParams;
  const current=upcomingSunday(seattleDate());
  const day=typeof date==="string" && isSunday(date) ? date : current;
  const result=await worshipAction({day});
  if ("error" in result) {
    if (result.error==="wwForbidden") redirect("/");
    return <main className="main-content"><LocalizedText id="wwError" /></main>;
  }
  return <main className="main-content"><WorshipBoard key={day} initial={result.week} current={current}/></main>;
}
