import { notFound, redirect } from "next/navigation";
import { worshipDiagnostics } from "@/lib/worship-diagnostics";
import { SourceReport } from "./source-report";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { isSunday } from "@/lib/weekly-worship";
import { LocalizedText } from "@/components/language-provider";
import { worshipAction } from "./actions";
import { WorshipBoard } from "./worship-board";

export const dynamic = "force-dynamic";
export const metadata = { robots: {index:false,follow:false} };

export default async function Page({searchParams}:{searchParams:Promise<{date?:string;diagnose?:string}>}) {
  const {date,diagnose}=await searchParams;
  const requested=diagnose==="1";
  if (requested && (typeof date!=="string" || !isSunday(date))) notFound();
  const current=upcomingSunday(seattleDate());
  const day=typeof date==="string" && isSunday(date) ? date : current;
  const result=await worshipAction({day});
  if ("error" in result) {
    if (result.error==="wwForbidden") redirect("/");
    if (result.error==="wwLocked") redirect("/worship");
    return <main className="main-content"><LocalizedText id="wwError" /></main>;
  }
  const diagnostics=await worshipDiagnostics(day,result.week.editor || !!result.week.canManageOpening,requested);
  if (requested) {
    if (!diagnostics?.report) notFound();
    return <main className="main-content"><SourceReport day={day} report={diagnostics.report}/></main>;
  }
  return <main className="main-content"><WorshipBoard key={day} initial={result.week} current={current}
    canDiagnose={!!diagnostics}/></main>;
}
