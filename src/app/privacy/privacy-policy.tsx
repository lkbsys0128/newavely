"use client";

import { TitleHelp } from "@/components/page-help-button";
import { useEffect, useRef, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import { useLanguage } from "@/components/language-provider";
import type { MessageKey } from "@/lib/i18n";
import styles from "./privacy.module.css";

const contactEmail = "newavelyccs@gmail.com";
const effectiveDate = "2026-12-25";
const retentionRows = [
  ["privacyAccount", "privacyAccountPeriod", "privacyAccountDetail"],
  ["privacyNewFamily", "privacyNewFamilyPeriod", "privacyNewFamilyDetail"],
  ["privacyAttendance", "privacyAttendancePeriod"],
  ["privacyAbsence", "privacyAbsencePeriod"],
  ["privacyAttendanceTotals", "privacyAttendanceTotalsPeriod", "privacyAttendanceTotalsDetail"],
  ["privacyCare", "privacyCarePeriod"],
  ["privacyPrayer", "privacyPrayerPeriod", "privacyPrayerDetail"],
  ["privacyPrayerTeam", "privacyPrayerTeamPeriod", "privacyPrayerTeamDetail"],
  ["privacyPersonal", "privacyPersonalPeriod", "privacyPersonalDetail"],
  ["privacyAudit", "privacyAuditPeriod"],
  ["privacyBackup", "privacyBackupPeriod", "privacyBackupDetail"],
] as const satisfies readonly (readonly [MessageKey, MessageKey, MessageKey?])[];

const privacySections = [
  ["privacy-retention", "privacyRetention"], ["privacy-data", "privacyDataTitle"],
  ["privacy-access", "privacyAccessTitle"], ["privacy-services", "privacyServicesTitle"],
  ["privacy-requests", "privacyRequestsTitle"],
] as const satisfies readonly (readonly [string, MessageKey])[];

function Disclosure({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <details id={id} className={styles.disclosure}>
      <summary>
        <span>{title}</span>
        <ChevronDown className={styles.chevron} size={18} aria-hidden="true" />
      </summary>
      <div className={styles.detailsBody}>{children}</div>
    </details>
  );
}

export function PrivacyPolicy() {
  const { locale, t } = useLanguage();
  const article = useRef<HTMLElement>(null);
  useEffect(() => {
    const sections = () => Array.from(article.current?.querySelectorAll("details") ?? []);
    const openLinkedSection = () => {
      const linked = sections().find(section => "#" + section.id === window.location.hash);
      if (linked && !linked.open) {
        linked.open = true;
        linked.scrollIntoView({ block: "start" });
      }
    };
    let previouslyClosed: HTMLDetailsElement[] | null = null;
    const preparePrint = () => {
      if (previouslyClosed) return;
      previouslyClosed = sections().filter(section => !section.open);
      previouslyClosed.forEach(section => { section.open = true; });
    };
    const restorePrint = () => {
      previouslyClosed?.forEach(section => { section.open = false; });
      previouslyClosed = null;
    };
    openLinkedSection();
    window.addEventListener("hashchange", openLinkedSection);
    window.addEventListener("beforeprint", preparePrint);
    window.addEventListener("afterprint", restorePrint);
    return () => {
      window.removeEventListener("hashchange", openLinkedSection);
      window.removeEventListener("beforeprint", preparePrint);
      window.removeEventListener("afterprint", restorePrint);
    };
  }, []);
  const effectiveDateLabel = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(effectiveDate));

  const [title, suffix] = t("privacyTitle").split(/(?=처리방침$)/);
  return (
    <main className="main-content" lang={locale}>
      <article ref={article} className={styles.policy} aria-labelledby="privacy-title">
        <header className={styles.header}>
          <h1 id="privacy-title"><span>{title}{suffix && <><wbr />{suffix}</>}</span><TitleHelp /></h1>
          <dl className={styles.metadata}>
            <div><dt>{t("privacyOperator")}</dt><dd>{t("privacyOperatorName")}</dd></div>
            <div><dt>{t("privacyContact")}</dt><dd><a href={`mailto:${contactEmail}`}>{contactEmail}</a></dd></div>
            <div><dt>{t("privacyEffectiveDate")}</dt><dd><time dateTime={effectiveDate}>{effectiveDateLabel}</time></dd></div>
          </dl>
          <nav className={styles.contents} aria-label={t("uiContents")}>
            {privacySections.map(([id, label]) => <a key={id} href={`#${id}`} onClick={() => {
              const section = document.getElementById(id);
              if (section instanceof HTMLDetailsElement) section.open = true;
            }}>{t(label)}</a>)}
          </nav>
        </header>

        <section className={styles.retention} aria-labelledby="privacy-retention">
          <h2 id="privacy-retention">{t("privacyRetention")}</h2>
          <p>{t("privacyRetentionIntro")}</p>
          <dl className={styles.retentionList}>
            {retentionRows.map(([title, period, detail]) => (
              <div key={title} className={styles.retentionRow}>
                <dt>{t(title)}</dt>
                <dd className={styles.period}>{t(period)}</dd>
                {detail && <dd className={styles.rowDetail}>{t(detail)}</dd>}
              </div>
            ))}
          </dl>
        </section>

        <Disclosure id="privacy-data" title={t("privacyDataTitle")}>
          <p>{t("privacyDataGoogle")}</p>
          <p>{t("privacyDataChurch")}</p>
          <p>{t("privacyDataSite")}</p>
          <p>{t("privacyHealthInput")}</p>
        </Disclosure>
        <Disclosure id="privacy-access" title={t("privacyAccessTitle")}>
          <p>{t("privacyAccessPublic")}</p>
          <p>{t("privacyAccessMembers")}</p>
          <p>{t("privacyAccessPrivate")}</p>
        </Disclosure>
        <Disclosure id="privacy-services" title={t("privacyServicesTitle")}>
          <p>{t("privacyServicesHosting")}</p>
          <p>{t("privacyServicesInputs")}</p>
          <p>{t("privacyServicesExternal")}</p>
          <a href={`https://policies.google.com/privacy?hl=${locale}`}>{t("privacyGooglePolicy")}</a>
        </Disclosure>
        <Disclosure id="privacy-requests" title={t("privacyRequestsTitle")}>
          <p>{t("privacyRequestsDetail")}</p>
          <p>{t("privacyRequestsSelf")}</p>
          <p>{t("privacyHealthReport")}</p>
          <a href="https://myaccount.google.com/connections">{t("privacyGoogleConnections")}</a>
        </Disclosure>
      </article>
    </main>
  );
}
