import { TitleHelp } from "@/components/page-help-button";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, LockKeyhole } from "lucide-react";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { renderAccess } from "@/lib/supabase/individual-access";
import { isRegisteredMember } from "@/lib/registration-access";
import { canManageBulletin, validBulletinDate, type Bulletin } from "@/lib/bulletin";
import { isScriptureRow } from "@/lib/bulletin-content";
import { LocalizedText } from "@/components/language-provider";
import { sermonNivReference } from "@/lib/sermon-scripture";
import styles from "../2026-12-06/sermon.module.css";

export const dynamic = "force-dynamic";
function readerContent(content: Bulletin["content"]) {
  if (!content) return null;
  const sermon = content.englishSermon;
  if (!sermon?.title?.trim() || !sermon.text?.trim()) return null;
  const scripture = content.sections?.find(section => section.title === "예배 순서" && section.visible)?.rows.find(isScriptureRow);
  return { sermon, niv: scripture && sermonNivReference(scripture.body, scripture.url) };
}

async function readSermon(date: string, preferDraft: boolean) {
  const { supabase, user, error } = await getRequestAuth();
  const live = await supabase.rpc("get_public_bulletin");
  const bulletin = live.data as Bulletin | null;
  const published = !live.error && bulletin?.event_date === date ? readerContent(bulletin.content) : null;
  const fallback = { reader: published, preview: false, failed: !!live.error };
  if ((published && !preferDraft) || !user || error) return fallback;

  // A preview link expresses intent only. Check the session and use the same
  // permission-checked RPC as the bulletin editor, never a service key.
  const member = await getRenderMemberRow(supabase, user.id);
  if (member.error || !isRegisteredMember(member.data)) return fallback;
  if (!canManageBulletin(member.data)) {
    const access = await renderAccess();
    if (!access.includes("bulletin") && !access.includes("publish")) return fallback;
  }
  const history = await supabase.rpc("get_bulletin_history");
  if (history.error || !Array.isArray(history.data)) return { reader: null, preview: false, failed: true };
  const draft = (history.data as Bulletin[]).find(item => item.event_date === date)?.draft_content;
  if (!draft) return fallback;
  return { reader: readerContent(draft), preview: true, failed: false };
}

export default async function Page({ params, searchParams }: {
  params: Promise<{ date: string }>;
  searchParams: Promise<{ preview?: string | string[] }>;
}) {
  const { date } = await params;
  if (!validBulletinDate(date)) notFound();
  const { reader, preview, failed } = await readSermon(date, (await searchParams)?.preview === "1");
  const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(date));
  const back = <Link className={styles.back} href={preview ? `/bulletin?date=${date}` : "/bulletin"} prefetch={false}>
    <ArrowLeft size={16} aria-hidden /><LocalizedText id="uiSermonBack" />
  </Link>;
  if (!reader) return <main className={`main-content ${styles.page}`} data-sermon-notice>
    <meta name="robots" content="noindex" />
    <article className={styles.article}>
      {back}
      <header className={styles.header}>
        <p lang="en"><time dateTime={date}>{dateLabel}</time> · English Sermon</p>
        <h1><LocalizedText id={failed ? "uiSermonReadError" : preview ? "uiSermonDraftEmpty" : "uiSermonUnavailable"} /><TitleHelp /></h1>
        <p><LocalizedText id={failed ? "uiSermonRetry" : preview ? "uiSermonSaveHint" : "uiSermonPublishHint"} /></p>
      </header>
    </article>
  </main>;
  const { sermon, niv } = reader;
  const paragraphs = sermon.text.split(/\n\s*\n/).filter(Boolean);
  const sections = new Map(paragraphs.flatMap((paragraph, index) => {
    const title = paragraph.trim();
    return title.length <= 100 && !title.includes("\n") &&
      /^(?:introduction|conclusion|application|\d{1,2}[.)]\s+.+)$/i.test(title) ? [[index, title] as const] : [];
  }));

  return <main className={`main-content ${styles.page}`} lang="en" data-sermon-reader><article className={styles.article} id="sermon-top">
    {back}
    {preview && <>
      <meta name="robots" content="noindex" />
      <div className={styles.preview} data-sermon-preview>
        <LockKeyhole size={16} aria-hidden /><LocalizedText id="uiSermonDraftPreview" />
      </div>
    </>}
    <header className={styles.header}><p><time dateTime={date}>{dateLabel}</time> · English Sermon</p><h1>{sermon.title}<TitleHelp /></h1></header>
    {niv && <p className={styles.scripture}><a href={niv.href} target="_blank" rel="noopener noreferrer">Read {niv.reference} (NIV) on Bible Gateway</a></p>}
    {sections.size > 1 && <details className={styles.contents}>
      <summary><LocalizedText id="sermonContents" /></summary>
      <nav aria-label="Sermon sections">{Array.from(sections, ([index, title]) => <a key={index} href={`#section-${index}`}>{title}</a>)}</nav>
    </details>}
    <div className={styles.body}>{paragraphs.map((paragraph, index) => sections.has(index)
      ? <h2 id={`section-${index}`} key={index}>{paragraph}</h2>
      : <p key={index} style={{ whiteSpace: "pre-wrap" }}>{paragraph}</p>)}</div>
    <a className={styles.back} href="#sermon-top"><LocalizedText id="uiBackToTop" /></a>
  </article></main>;
}
