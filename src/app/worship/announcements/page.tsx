import { redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { WeeklyAnnouncementsEditor } from "./weekly-announcements-editor";
import css from "./announcements.module.css";

export default async function WeeklyAnnouncementsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  if (!(await getRenderNavigation()).role) redirect("/");
  const current = upcomingSunday(seattleDate());
  const { date } = await searchParams;
  const day = typeof date === "string" && isSunday(date) && date <= shiftWeek(current, 1) ? date : current;
  const { supabase } = await getRequestAuth();
  const { data, error } = await supabase.rpc("read_weekly_announcements", { p_day: day });
  if (error?.code === "42501") redirect("/");

  return <main className="main-content">
    <div className={css.page}>
      <h1><LocalizedText id="adsWorkspace" /></h1>
      {data && !error ? <WeeklyAnnouncementsEditor key={day} initial={data} maxDay={shiftWeek(current, 1)} currentDay={current} />
        : <p role="alert"><LocalizedText id="pastoralUnavailable" /></p>}
    </div>
  </main>;
}
