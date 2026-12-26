import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { prayerRequestMailto } from "@/lib/announcements";
import { localeCookie, parseLocale } from "@/lib/i18n";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import css from "../../worship/announcements/announcements.module.css";

export default async function PrayerRequestPage() {
  const [navigation, cookieStore] = await Promise.all([getRenderNavigation(), cookies()]);
  if (!navigation.role) redirect("/");
  const locale = parseLocale(cookieStore.get(localeCookie)?.value);
  const href = roleLabBlocksExternalEffects(process.env) ? null : prayerRequestMailto(process.env.PASTORAL_PRAYER_EMAIL, locale);
  return <main className="main-content"><div className={css.page}>
    <Link href="/prayer" prefetch={false}><LocalizedText id="prayer" /></Link>
    <h1><LocalizedText id="pastoralPrayerRequest" /></h1>
    <section className={css.surface}>
      <p><LocalizedText id="pastoralPrayerInstructions" /></p>
      <p className={css.status}><LocalizedText id="pastoralPrayerPrivacy" /></p>
      {href ? <div className={css.controls}><a className="primary-button" href={href}>
        <LocalizedText id="pastoralPrayerCompose" />
      </a></div> : <p role="status"><LocalizedText id="pastoralPrayerUnavailable" /></p>}
    </section>
  </div></main>;
}
