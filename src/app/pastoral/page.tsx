import { redirect } from "next/navigation";
import { announcementWorkspaceHref } from "@/lib/announcements";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { overviewData } from "./overview-data";
import { PastoralOverview } from "./pastoral-overview";

export default async function PastoralPage() {
  const viewer = await getRenderNavigation();
  const { items, access } = viewer;
  if (!items.some(item => item.href === "/pastoral")) redirect("/");
  const today = seattleDate();
  const day = upcomingSunday(today);
  const { supabase } = await getRequestAuth();
  const data = await overviewData(supabase, viewer, today, day);
  return <PastoralOverview day={day} adsHref={announcementWorkspaceHref(day)} data={data}
    sermons={items.some(item => item.href === "/sermons")}
    mail={access.includes("pastoral") && !roleLabBlocksExternalEffects(process.env)} />;
}
