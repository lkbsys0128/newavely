import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { isSunday, shiftWeek } from "@/lib/weekly-worship";
import { visibleWorshipTeams } from "@/lib/navigation";
import { worshipHref } from "@/lib/worship-workspaces";
import { WeeklyAnnouncementsEditor } from "./weekly-announcements-editor";
import { canUseSlidePreview, slideTarget } from "./slide-access";
import css from "./announcements.module.css";

export default async function WeeklyAnnouncementsPage({ searchParams }: { searchParams: Promise<{ date?: string }> }) {
  const navigation = await getRenderNavigation();
  if (!navigation.role) redirect("/");
  const current = upcomingSunday(seattleDate());
  const { date } = await searchParams;
  if (date !== undefined && (typeof date !== "string" || !isSunday(date) || date > shiftWeek(current, 1))) {
    return <main className="main-content"><div className={css.page}>
      <h1><LocalizedText id="adsWorkspace" /><TitleHelp /></h1>
      <p role="alert"><LocalizedText id="adsBadDate" /></p>
      <Link href="/worship/announcements" prefetch={false}><LocalizedText id="wwCurrent" /></Link>
    </div></main>;
  }
  const day = date ?? current;
  const { supabase } = await getRequestAuth();
  const { data, error } = await supabase.rpc("read_weekly_announcements", { p_day: day });
  if (error?.code === "42501") redirect("/");
  const canViewService = visibleWorshipTeams(navigation.items.find(item => item.href === "/worship")).includes("service");
  const back = canViewService ? { href: worshipHref({ team: "service" }, day), label: "wwOps" as const }
    : navigation.items.some(item => item.href === "/pastoral") ? { href: "/pastoral", label: "pastoralTitle" as const } : undefined;

  return <main className="main-content">
    <div className={css.page}>
      {data && !error ? <WeeklyAnnouncementsEditor slides={await canUseSlidePreview() && (slideTarget()?.fn !== "nw-ads-v1-archive-read" || (day === "2026-12-27" && data.revision === 2))} key={day} initial={data} maxDay={shiftWeek(current, 1)} currentDay={current} back={back} />
        : <><h1><LocalizedText id="adsWorkspace" /><TitleHelp /></h1><p role="alert"><LocalizedText id="pastoralUnavailable" /></p></>}
    </div>
  </main>;
}
