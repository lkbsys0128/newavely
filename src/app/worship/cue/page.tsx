import { notFound, redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { isSunday } from "@/lib/weekly-worship";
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
  return <main className="main-content">
    {cue === "failed" ? <LocalizedText id="wwError" /> : <CueSheet key={day} initial={cue} />}
  </main>;
}
