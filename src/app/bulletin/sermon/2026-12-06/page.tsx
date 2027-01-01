import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import paragraphs from "@/content/sermons/2026-12-06.en.json";
import styles from "./sermon.module.css";

export const metadata = { title: "The Light That Begins in Darkness | Newavely" };
const headingIndices = [3, 11, 26, 47, 69, 86];

export default function SermonPage() {
  return <main className={`main-content ${styles.page}`} lang="en" data-sermon-reader>
    <article className={styles.article} id="sermon-top">
      <Link className={styles.back} href="/bulletin" prefetch={false}><ArrowLeft size={16} aria-hidden="true" /><LocalizedText id="uiSermonBack" /></Link>
      <header className={styles.header}>
        <span className="newave-logo" aria-hidden="true" />
        <p><time dateTime="2026-12-06">December 6, 2026</time> · English Sermon</p>
        <h1>{paragraphs[0]}<TitleHelp /></h1>
        <p>{paragraphs[1]}</p><p>{paragraphs[2]}</p>
      </header>
      <details className={styles.contents}><summary><LocalizedText id="sermonContents" /></summary>
        <nav aria-label="Sermon sections">{headingIndices.map(index => <a href={`#section-${index}`} key={index}>{paragraphs[index]}</a>)}</nav>
      </details>
      <div className={styles.body}>{paragraphs.slice(3).map((text, offset) => {
        const index = offset + 3;
        return headingIndices.includes(index)
          ? <h2 id={`section-${index}`} key={index}>{text}</h2>
          : <p key={index}>{text}</p>;
      })}</div>
      <a className={styles.back} href="#sermon-top"><LocalizedText id="uiBackToTop" /></a>
    </article>
  </main>;
}
