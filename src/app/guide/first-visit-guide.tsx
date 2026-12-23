"use client";

import Link from "next/link";
import { ArrowRight, BookOpenText, CalendarCheck, ChevronRight, HandHeart, Newspaper, UserRound, Users, type LucideIcon } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import styles from "./guide.module.css";

function GuideLink({ href, icon: Icon, title, description }: {
  href: string;
  icon: LucideIcon;
  title: string;
  description: string;
}) {
  return (
    <Link className={styles.link} href={href}>
      <Icon size={20} aria-hidden="true" />
      <span><strong>{title}</strong><span>{description}</span></span>
      <ChevronRight size={17} aria-hidden="true" />
    </Link>
  );
}

export function FirstVisitGuide({ memberExperience }: { memberExperience: boolean }) {
  const { locale, t } = useLanguage();

  return (
    <main className="main-content" lang={locale}>
      <article className={styles.guide} aria-labelledby="guide-title">
        <h1 id="guide-title">{t("firstVisitGuide")}</h1>

        <nav className={styles.section} aria-labelledby="guide-public">
          <h2 id="guide-public">{t("guidePublic")}</h2>
          <GuideLink href="/bulletin" icon={Newspaper} title={t("homeBulletin")} description={t("guideBulletinDescription")} />
          <GuideLink href="/prayer" icon={HandHeart} title={t("mxPrayer")} description={t("guidePrayerDescription")} />
        </nav>

        <section className={styles.section} aria-labelledby="guide-registration">
          <h2 id="guide-registration">{t("registrationLinkTitle")}</h2>
          <p>{t("guideRequestDescription")}</p>
          <p className={styles.examples}>{t("registrationNoteExamples")}</p>
          <Link className={`primary-button ${styles.start}`} href="/#sign-in">
            {t("guideStart")}
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </section>

        <nav className={styles.section} aria-labelledby="guide-member">
          <h2 id="guide-member">{t("guideAfterApproval")}</h2>
          {memberExperience ? (
            <>
              <GuideLink href="/community?kind=worship" icon={CalendarCheck} title={t("mxSelfWorship")} description={t("mxSundayOnly")} />
              <GuideLink href="/community?kind=group" icon={Users} title={t("mxMyGroup")} description={t("guideGroupDescription")} />
              <GuideLink href="/space" icon={BookOpenText} title={t("mxSpace")} description={t("guideSpaceDescription")} />
            </>
          ) : (
            <GuideLink href="/profile" icon={UserRound} title={t("profile")} description={t("guideProfileDescription")} />
          )}
        </nav>
      </article>
    </main>
  );
}
