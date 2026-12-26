import Link from "next/link";
import { redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { searchAnnouncementTemplates } from "../actions";
import { AnnouncementTemplateLibrary } from "./template-library";
import css from "../announcements.module.css";

export default async function AnnouncementTemplatesPage() {
  if (!(await getRenderNavigation()).role) redirect("/");
  const result = await searchAnnouncementTemplates();
  if ("error" in result && result.error === "adsWriteDenied") redirect("/");
  return <main className="main-content"><div className={css.page}>
    <h1><LocalizedText id="adsTemplates" /></h1>
    <Link href="/worship/announcements" prefetch={false}><LocalizedText id="adsWorkspace" /></Link>
    {"data" in result ? <AnnouncementTemplateLibrary {...result.data} />
      : <p role="alert"><LocalizedText id="pastoralUnavailable" /></p>}
  </div></main>;
}
