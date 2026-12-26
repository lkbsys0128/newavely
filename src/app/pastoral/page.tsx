import Link from "next/link";
import { redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { announcementWorkspaceHref } from "@/lib/announcements";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import { seattleDate } from "@/lib/prayer-meetings";
import { upcomingSunday } from "@/lib/sermons";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import css from "../worship/announcements/announcements.module.css";

export default async function PastoralPage() {
  const { items, access } = await getRenderNavigation();
  if (!items.some(item => item.href === "/pastoral")) redirect("/");
  const hasPastoralGrant = access.includes("pastoral");
  const day = upcomingSunday(seattleDate());
  const { supabase } = await getRequestAuth();
  const { data: ads, error } = await supabase.rpc("read_weekly_announcements", { p_day: day });

  return <main className="main-content"><div className={css.page}>
    <h1><LocalizedText id="pastoralTitle" /></h1>
    <div className={css.links}>
      <Link className={css.surface} href={announcementWorkspaceHref(day)} prefetch={false}>
        <strong><LocalizedText id="adsWorkspace" /></strong>
        <small>{day} · <LocalizedText id={error ? "pastoralUnavailable" : ads?.approved ? "adsApproved" : "adsPending"} /></small>
      </Link>
      {items.some(item => item.href === "/sermons") && <Link className={css.surface} href="/sermons" prefetch={false}>
        <LocalizedText id="pastoralSermons" />
      </Link>}
      {hasPastoralGrant && <Link className={css.surface} href="/pastoral/care" prefetch={false}><LocalizedText id="pastoralCare" /></Link>}
      {hasPastoralGrant && !roleLabBlocksExternalEffects(process.env) && <a className={css.surface} href="https://mail.google.com/" target="_blank" rel="noreferrer">
        <LocalizedText id="pastoralInbox" />
      </a>}
    </div>
  </div></main>;
}
