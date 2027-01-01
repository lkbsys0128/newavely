import { TitleHelp } from "@/components/page-help-button";
import { cookies } from "next/headers";
import { ArrowUpRight } from "lucide-react";
import { LocalizedText } from "@/components/language-provider";
import { prayerRequestMailto } from "@/lib/announcements";
import { localeCookie, parseLocale } from "@/lib/i18n";
import { allowed } from "@/lib/permission-center";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { PrayerRequestChannels } from "./prayer-request-channels";
import { PrayerTeamInbox } from "./prayer-team-inbox";
import styles from "./prayer-request.module.css";

export const metadata = { title: "형제교회 청장년부 뉴웨이브 중보기도 요청" };
export const dynamic = "force-dynamic";

export default async function PrayerRequestPage({ searchParams }: { searchParams: Promise<{ before?: string | string[] }> }) {
  const cookieStore = await cookies();
  const locale = parseLocale(cookieStore.get(localeCookie)?.value);
  const externalEffectsBlocked = roleLabBlocksExternalEffects(process.env);
  const href = externalEffectsBlocked ? null : prayerRequestMailto(process.env.PASTORAL_PRAYER_EMAIL, locale);
  const recipient = href ? decodeURIComponent(new URL(href).pathname) : null;
  const showTeamRequests = hasSupabaseEnv();
  const navigation = showTeamRequests ? await getRenderNavigation() : null;
  const canReadInbox = Boolean(navigation?.role && (
    allowed(navigation.role, "prayerTeam") || navigation.access.includes("prayerTeam")
  ));
  const personal = <div className={styles.panel}>
    <p className={styles.lead}><LocalizedText id="pastoralPrayerInstructions" /></p>
    <div className={styles.details}>
      {href && recipient ? <>
        <dl className={styles.recipient}>
          <dt><LocalizedText id="pastoralPrayerRecipient" /></dt>
          <dd><bdi>{recipient}</bdi></dd>
        </dl>
        <a className="primary-button" href={href}>
          <LocalizedText id="pastoralPrayerCompose" /> <ArrowUpRight size={16} aria-hidden="true" />
        </a>
      </> : <p role="status"><LocalizedText id="pastoralPrayerUnavailable" /></p>}
      <p className={styles.note}><LocalizedText id="pastoralPrayerPrivacy" /></p>
    </div>
  </div>;

  return <main className="main-content"><div className={styles.page}>
    <header className={styles.header}>
      <h1>
        <span>
          <span className={styles.organisation}><LocalizedText id="pastoralPrayerOrganisation" /></span>{" "}
          <LocalizedText id="pastoralPrayerHeading" />
        </span>
        <TitleHelp />
      </h1>
      {showTeamRequests && <p className={styles.intro}><LocalizedText id="pastoralPrayerIntro" /></p>}
    </header>
    {canReadInbox && <a className={styles.inboxJump} href="#prayer-team-inbox"><LocalizedText id="pastoralPrayerInboxHeading" /></a>}
    {showTeamRequests ? <PrayerRequestChannels personal={personal} canReadInbox={canReadInbox} /> : <section className={styles.personalOnly}>{personal}</section>}
    {canReadInbox && <PrayerTeamInbox locale={locale} before={(await searchParams).before} />}
  </div></main>;
}
