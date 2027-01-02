import { notFound, redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { isSunday } from "@/lib/weekly-worship";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { myCueRoster } from "./my-roster";
import { myCueNames } from "./my-assignments";
import { readCue } from "./actions";
import { CueSheet } from "./cue-sheet";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

export default async function Page({ searchParams }: {searchParams: Promise<{date?: string}>}) {
  const { date } = await searchParams;
  const day = date ?? upcomingSunday(seattleDate());
  if (typeof day !== "string" || !isSunday(day)) notFound();
  const cue = await readCue(day);
  if (cue === "denied") redirect("/");
  if (cue === "locked") redirect("/worship/cue");
  const nav = cue !== "failed" ? await getRenderNavigation() : null;
  const [mine, roster] = cue === "failed" ? [[], undefined] : await Promise.all([
    myCueNames(cue, nav?.inboxMember),
    myCueRoster(day, cue.current, nav?.inboxMember, nav?.role === "owner" || nav?.role === "admin" || nav?.access.includes("ministryLead")),
  ]);
  const canEditPrayer = cue !== "failed" && !cue.team && !cue.shared && day >= cue.current &&
    (nav?.role === "owner" || nav?.role === "admin" || !!nav?.access.includes("bulletin"));
  return <main className="main-content">
    {cue === "failed" ? <LocalizedText id="wwError" /> : <CueSheet canEditPrayer={canEditPrayer} key={day} initial={cue} myNames={mine} roster={roster} />}
  </main>;
}
