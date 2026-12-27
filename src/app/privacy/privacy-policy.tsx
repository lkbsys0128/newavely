"use client";

import type { ReactNode } from "react";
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

function Disclosure({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className={styles.disclosure}>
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
  const effectiveDateLabel = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    dateStyle: "long",
    timeZone: "UTC",
  }).format(new Date(effectiveDate));

  return (
    <main className="main-content" lang={locale}>
      <article className={styles.policy} aria-labelledby="privacy-title">
        <header className={styles.header}>
          <h1 id="privacy-title">{t("privacyTitle")}</h1>
          <dl className={styles.metadata}>
            <div><dt>{t("privacyOperator")}</dt><dd>{t("privacyOperatorName")}</dd></div>
            <div><dt>{t("privacyContact")}</dt><dd><a href={`mailto:${contactEmail}`}>{contactEmail}</a></dd></div>
            <div><dt>{t("privacyEffectiveDate")}</dt><dd><time dateTime={effectiveDate}>{effectiveDateLabel}</time></dd></div>
          </dl>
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

        <Disclosure title={t("privacyDataTitle")}>
          <p>{t("privacyDataGoogle")}</p>
          <p>{t("privacyDataChurch")}</p>
          <p>{t("privacyDataSite")}</p>
          <p>{t("privacyHealthInput")}</p>
        </Disclosure>
        <Disclosure title={t("privacyAccessTitle")}>
          <p>{t("privacyAccessPublic")}</p>
          <p>{t("privacyAccessMembers")}</p>
          <p>{t("privacyAccessPrivate")}</p>
        </Disclosure>
        <Disclosure title={t("privacyServicesTitle")}>
          <p>{t("privacyServicesHosting")}</p>
          <p>{t("privacyServicesInputs")}</p>
          <p>{t("privacyServicesExternal")}</p>
          <a href={`https://policies.google.com/privacy?hl=${locale}`}>{t("privacyGooglePolicy")}</a>
        </Disclosure>
        <Disclosure title={t("privacyRequestsTitle")}>
          <p>{t("privacyRequestsDetail")}</p>
          <p>{t("privacyRequestsSelf")}</p>
          <p>{t("privacyHealthReport")}</p>
          <a href="https://myaccount.google.com/connections">{t("privacyGoogleConnections")}</a>
        </Disclosure>
      </article>
    </main>
  );
}
