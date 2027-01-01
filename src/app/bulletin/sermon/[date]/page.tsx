import { TitleHelp } from "@/components/page-help-button";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { validBulletinDate, type Bulletin } from "@/lib/bulletin";
import { isScriptureRow } from "@/lib/bulletin-content";
import { LocalizedText } from "@/components/language-provider";
import { sermonNivReference } from "@/lib/sermon-scripture";
import styles from "../2026-12-06/sermon.module.css";

export const dynamic = "force-dynamic";
export default async function Page({ params }: { params: Promise<{ date: string }> }) {
  const { date } = await params;
  if (!validBulletinDate(date)) notFound();
  const { supabase } = await getRequestAuth();
  const result = await supabase.rpc("get_public_bulletin");
  const bulletin = result.data as Bulletin | null;
  const sermon = bulletin?.content?.englishSermon;
  if (result.error || bulletin?.event_date !== date || !sermon?.text || !sermon.title) notFound();
  const scripture = bulletin.content?.sections.find(section => section.title === "예배 순서" && section.visible)?.rows.find(isScriptureRow);
  const niv = scripture && sermonNivReference(scripture.body, scripture.url);
  const paragraphs = sermon.text.split(/\n\s*\n/).filter(Boolean);
  const sections = new Map(paragraphs.flatMap((paragraph, index) => {
    const title = paragraph.trim();
    return title.length <= 100 && !title.includes("\n") &&
      /^(?:introduction|conclusion|application|\d{1,2}[.)]\s+.+)$/i.test(title) ? [[index, title] as const] : [];
  }));

  const dateLabel = new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(date));
  return <main className={`main-content ${styles.page}`} lang="en" data-sermon-reader><article className={styles.article} id="sermon-top">
    <Link className={styles.back} href="/bulletin" prefetch={false}><ArrowLeft size={16} aria-hidden /><LocalizedText id="uiSermonBack" /></Link>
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
