"use client";

import { BookOpen, ChevronDown, MessageSquare } from "lucide-react";
import { useLanguage } from "./language-provider";
import type { MessageKey } from "@/lib/i18n";
import styles from "./ai-skill-guide.module.css";

const guides = {
  sermonPair: ["pairGuideTitle", "pairGuideInput", "pairGuideProcess", "pairGuideReview"],
  host: ["aiSkillHostTitle", "aiSkillHostInput", "aiSkillHostProcess", "aiSkillHostReview"],
  prayer: ["aiSkillPrayerTitle", "aiSkillPrayerInput", "aiSkillPrayerProcess", "aiSkillPrayerReview"],
  sermon: ["aiSkillSermonTitle", "aiSkillSermonInput", "aiSkillSermonProcess", "aiSkillSermonReview"],
  sharing: ["aiSkillSharingTitle", "aiSkillSharingInput", "aiSkillSharingProcess", "aiSkillSharingReview"],
  announcements: ["aiSkillAnnouncementsTitle", "aiSkillAnnouncementsInput", "aiSkillAnnouncementsProcess", "aiSkillAnnouncementsReview"],
} as const satisfies Record<string, readonly MessageKey[]>;

export function AiSkillGuide({ kind }: { kind: keyof typeof guides }) {
  const { t, locale } = useLanguage();
  const [title, input, process, review] = guides[kind];
  return <div className={styles.guide} lang={locale}>
    <p className={styles.privacy}>{t("aiSkillPrivacy")}</p>
    <details data-ai-skill={kind}>
      <summary className={styles.trigger}>
        <BookOpen size={16} aria-hidden="true" />
        <span>{t("aiSkillGuide")} <span className={styles.name}>· {t(title)}</span></span>
        <ChevronDown size={16} className={styles.chevron} aria-hidden="true" />
      </summary>
      <div className={styles.body}>
        <dl>
          {([["aiSkillInput", input], ["aiSkillProcess", process], ["aiSkillReview", review]] as const).map(([label, text]) => <div key={label}>
            <dt>{t(label)}</dt><dd>{t(text)}</dd>
          </div>)}
        </dl>
        <div className={styles.feedback}>
          <p>{t("aiSkillContact")}</p>
          <a href={kind==="host"?"/feedback?skill=host#feedback-create":"/feedback#feedback-create"} target="_blank" rel="noopener noreferrer">
            <MessageSquare size={16} aria-hidden="true" />{t(kind==="host"?"aiSkillHostRequest":"aiSkillFeedback")}
          </a>
        </div>
      </div>
    </details>
  </div>;
}
