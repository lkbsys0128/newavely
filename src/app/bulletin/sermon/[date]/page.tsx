import { notFound } from "next/navigation";
import Link from "next/link";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { validBulletinDate, type Bulletin } from "@/lib/bulletin";
import { isScriptureRow } from "@/lib/bulletin-content";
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
  return <main className={`main-content ${styles.page}`}><article className={styles.article} lang="en"><Link className={styles.back} href="/bulletin">Back to bulletin</Link><header className={styles.header}><time>{date}</time><h1>{sermon.title}</h1></header>
    {niv && <p className={styles.scripture}><a href={niv.href} target="_blank" rel="noopener noreferrer">Read {niv.reference} (NIV) on Bible Gateway</a></p>}
    <div className={styles.body}>{sermon.text.split(/\n\s*\n/).filter(Boolean).map((paragraph, index) => <p key={index} style={{ whiteSpace: "pre-wrap" }}>{paragraph}</p>)}</div>
  </article></main>;
}
