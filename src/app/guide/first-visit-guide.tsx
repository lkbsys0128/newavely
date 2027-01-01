"use client";

import { TitleHelp } from "@/components/page-help-button";
import { FadeImage } from "@/components/fade-image";
import Link from "next/link";
import {
  ArrowRight, BookHeart, BookOpen, BookOpenText, CalendarCheck, CalendarDays, ChevronDown, ChevronRight,
  HandHeart, Languages, ListOrdered, Megaphone, Moon, Newspaper, NotebookPen, Settings2, Share2,
  ShieldCheck, Sparkles, Type, UserRound, Users, type LucideIcon,
} from "lucide-react";
import type { ReactNode } from "react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import styles from "./guide.module.css";

function GuideSection({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <details className={styles.section}>
      <summary>
        <Icon size={20} aria-hidden="true" />
        <span>{title}</span>
        <ChevronDown className={styles.indicator} size={19} aria-hidden="true" />
      </summary>
      <div className={styles.body}>{children}</div>
    </details>
  );
}

function GuideFeature({ href, icon: Icon, title, description }: {
  href?: string;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  const label = <><Icon size={19} aria-hidden="true" /><span><strong>{title}</strong><span>{description}</span></span></>;
  return (
    <li>
      {href ? (
        <Link prefetch={false} className={styles.feature} href={href}>{label}<ChevronRight size={17} aria-hidden="true" /></Link>
      ) : <div className={styles.feature}>{label}</div>}
    </li>
  );
}

function GuideExample({ topic, alt }: { topic: "bulletin" | "prayer" | "settings"; alt: MessageKey }) {
  const { locale, t } = useLanguage();
  return (
    <figure className={styles.example}>
      <FadeImage src={`/guide/${topic}-${locale}.webp`} alt={t(alt)} width={780}
        height={topic === "settings" ? 290 : 1480} unoptimized />
      <figcaption>{t("guideExample")}</figcaption>
    </figure>
  );
}

export function FirstVisitGuide({ memberExperience }: { memberExperience: boolean }) {
  const { locale, t } = useLanguage();

  return (
    <main className="main-content" lang={locale}>
      <article className={styles.guide} aria-labelledby="guide-title">
        <h1 id="guide-title">{t("firstVisitGuide")}<TitleHelp /></h1>

        <GuideSection icon={UserRound} title={t("registrationLinkTitle")}>
          <p>{t("guideRequestDescription")}</p>
          <p className={styles.examples}>{t("registrationNoteExamples")}</p>
          <Link prefetch={false} className={`primary-button ${styles.start}`} href="/#sign-in">
            {t("guideStart")}
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
          {memberExperience && <p>{t("uiGuideNext")}</p>}
        </GuideSection>

        <GuideSection icon={Newspaper} title={t("bulletin")}>
          <p>{t("guidePublicPage")}</p>
          <ul className={styles.features}>
            <GuideFeature icon={ListOrdered} title={t("bulletinWorshipTab")} description={t("guideBulletinWorship")} />
            <GuideFeature icon={Megaphone} title={t("bulletinNewsTab")} description={t("guideBulletinNews")} />
            <GuideFeature icon={CalendarDays} title={t("bulletinCalendarTab")} description={t("guideBulletinCalendar")} />
            <GuideFeature icon={BookOpen} title={t("bulletinDiscussionTab")} description={t("guideBulletinDiscussion")} />
            {memberExperience && <GuideFeature icon={NotebookPen} title={t("mxNotes")} description={t("guideBulletinNotes")} />}
            <GuideFeature icon={Users} title={t("bulletinInfoTab")} description={t("guideBulletinInfo")} />
            <GuideFeature icon={Languages} title={t("navLanguage")} description={t("guideBulletinLanguage")} />
            <GuideFeature icon={Share2} title={t("share")} description={t("guideSharePage")} />
          </ul>
          <Link prefetch={false} className={styles.destination} href="/bulletin">{t("guideOpenBulletin")}<ArrowRight size={17} aria-hidden="true" /></Link>
          {memberExperience && <GuideExample topic="bulletin" alt="guideBulletinExample" />}
        </GuideSection>

        <GuideSection icon={HandHeart} title={t("mxPrayer")}>
          <p>{t("guidePublicPage")}</p>
          <ul className={styles.features}>
            <GuideFeature icon={ListOrdered} title={t("prayerOrder")} description={t("guidePrayerOrder")} />
            {memberExperience && <>
              <GuideFeature icon={ChevronDown} title={t("mxPrayerSharing")} description={t("guidePrayerSharing")} />
              <GuideFeature icon={BookHeart} title={t("mxReflection")} description={t("guidePrayerNotes")} />
            </>}
            <GuideFeature icon={Share2} title={t("share")} description={t("guideSharePage")} />
          </ul>
          <Link prefetch={false} className={styles.destination} href="/prayer">{t("guideOpenPrayer")}<ArrowRight size={17} aria-hidden="true" /></Link>
          {memberExperience && <GuideExample topic="prayer" alt="guidePrayerExample" />}
        </GuideSection>

        <GuideSection icon={Users} title={t("guideAfterApproval")}>
          <ul className={styles.features}>
            {memberExperience ? (
              <>
                <GuideFeature href="/community?kind=worship" icon={CalendarCheck} title={t("mxSelfWorship")} description={t("mxSundayOnly")} />
                <GuideFeature href="/community?kind=group" icon={Users} title={t("mxMyGroup")} description={t("guideGroupDescription")} />
                <GuideFeature href="/space" icon={BookOpenText} title={t("mxSpace")} description={t("guideSpaceDescription")} />
              </>
            ) : (
              <GuideFeature href="/profile" icon={UserRound} title={t("profile")} description={t("guideProfileDescription")} />
            )}
          </ul>
        </GuideSection>

        <GuideSection icon={Settings2} title={t("navPreferences")}>
          <p>{t("guidePreferencesLocation")}</p>
          <ul className={styles.features}>
            <GuideFeature icon={Languages} title={t("navLanguage")} description={t("guideLanguage")} />
            <GuideFeature icon={Moon} title={t("navTheme")} description={t("guideTheme")} />
            <GuideFeature icon={Sparkles} title={t("seasonal")} description={t("guideSeasonal")} />
            <GuideFeature icon={Type} title={t("textSize")} description={t("guideTextSize")} />
          </ul>
          <GuideExample topic="settings" alt="guideSettingsExample" />
        </GuideSection>

        <Link prefetch={false} href="/privacy" className={styles.section}>
          <ShieldCheck size={20} aria-hidden="true" />
          <span>{t("privacyLink")}</span>
          <ChevronRight size={19} aria-hidden="true" />
        </Link>
      </article>
    </main>
  );
}
