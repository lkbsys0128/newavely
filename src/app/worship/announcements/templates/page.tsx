import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { announcementWorkspaceHref } from "@/lib/announcements";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { searchAnnouncementTemplates } from "../actions";
import { AnnouncementTemplateLibrary } from "./template-library";
import css from "../announcements.module.css";

export default async function AnnouncementTemplatesPage({ searchParams }: { searchParams: Promise<{ date?: string | string[] }> }) {
  if (!(await getRenderNavigation()).role) redirect("/");
  const [result, { date }] = await Promise.all([searchAnnouncementTemplates("", true), searchParams]);
  const backHref = announcementWorkspaceHref(typeof date === "string" ? date : undefined);
  if ("error" in result && result.error === "adsWriteDenied") redirect("/");
  return <main className="main-content"><div className={css.page}>
    {"data" in result ? <AnnouncementTemplateLibrary {...result.data} backHref={backHref} />
      : <>
        <Link href={backHref} prefetch={false}><LocalizedText id="adsWorkspace" /></Link>
        <h1><LocalizedText id="adsTemplates" /><TitleHelp /></h1>
        <p role="alert"><LocalizedText id="pastoralUnavailable" /></p>
      </>}
  </div></main>;
}
