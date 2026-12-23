"use client";

import Link from "next/link";
import { ArrowRight, HandHeart, Newspaper } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import styles from "./guide.module.css";

export function FirstVisitGuide() {
  const { locale, t } = useLanguage();

  return (
    <main className="main-content" lang={locale}>
      <article className={styles.guide} aria-labelledby="guide-title">
        <h1 id="guide-title">{t("firstVisitGuide")}</h1>

        <ol className={styles.steps}>
          <li>
            <h2>{t("homeGoogleSignIn")}</h2>
            <p>{t("guideSignInDescription")}</p>
          </li>
          <li>
            <h2>{t("registrationLinkTitle")}</h2>
            <p>{t("guideRequestDescription")}</p>
            <p className={styles.examples}>{t("registrationNoteExamples")}</p>
          </li>
          <li>
            <h2>{t("guideApproval")}</h2>
            <p>{t("guideApprovalDescription")}</p>
          </li>
        </ol>

        <Link className={`primary-button ${styles.start}`} href="/#sign-in">
          {t("guideStart")}
          <ArrowRight size={18} aria-hidden="true" />
        </Link>

        <nav className={styles.resources} aria-labelledby="guide-public">
          <h2 id="guide-public">{t("guidePublic")}</h2>
          <div>
            <Link href="/bulletin"><Newspaper size={18} aria-hidden="true" />{t("bulletin")}</Link>
            <Link href="/prayer"><HandHeart size={18} aria-hidden="true" />{t("prayer")}</Link>
          </div>
        </nav>
      </article>
    </main>
  );
}
