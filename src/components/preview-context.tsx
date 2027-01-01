import Link from "next/link";
import { LocalizedText } from "./language-provider";
import type { MessageKey } from "@/lib/i18n";
import styles from "./preview-context.module.css";

const scenarios: { title: MessageKey; links: { href: string; label: MessageKey }[] }[] = [
  { title: "wwPreviewPrep", links: [
    { href: "/worship/preview", label: "wwProgressTitle" },
    { href: "/worship/preview?team=music&draft=1", label: "wwBand" },
    { href: "/worship/preview?team=service&view=team", label: "wwOps" },
    { href: "/worship/preview?cue=1", label: "cueTitle" },
  ] },
  { title: "wwPreviewScript", links: [
    { href: "/worship/preview?task=script&view=editor&noSermon=1", label: "wwPreviewNoSermon" },
    { href: "/worship/preview?task=script&view=editor&greeting=1", label: "wwPreviewGreeting" },
    { href: "/worship/preview?task=script&view=read", label: "wwPreviewRead" },
  ] },
  { title: "wwPreviewSync", links: [
    { href: "/worship/preview/bulletin-sync", label: "worshipSyncTitle" },
    { href: "/worship/preview/announcements", label: "adsWorkspace" },
  ] },
];

export function PreviewContext({ worship = false }: { worship?: boolean }) {
  return <aside className={styles.context}>
    <p><strong><LocalizedText id="wwPreviewData" /></strong><span><LocalizedText id="wwPreviewShortcut" /></span></p>
    {worship && <details>
      <summary><LocalizedText id="wwPreviewScenarios" /></summary>
      <nav aria-label="Preview scenarios">
        {scenarios.map(group => <div key={group.title}>
          <strong><LocalizedText id={group.title} /></strong>
          {group.links.map(link => <Link key={link.href} href={link.href} prefetch={false}><LocalizedText id={link.label} /></Link>)}
        </div>)}
      </nav>
    </details>}
  </aside>;
}
