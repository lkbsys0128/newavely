import { cookies } from "next/headers";
import { LocalizedText } from "@/components/language-provider";
import { prayerRequestMailto } from "@/lib/announcements";
import { localeCookie, parseLocale } from "@/lib/i18n";
import { roleLabBlocksExternalEffects } from "@/lib/role-lab-config";
import css from "../worship/announcements/announcements.module.css";

export const metadata = { title: "형제교회 청장년부 뉴웨이브 중보기도 요청" };

export default async function PrayerRequestPage() {
  const cookieStore = await cookies();
  const locale = parseLocale(cookieStore.get(localeCookie)?.value);
  const href = roleLabBlocksExternalEffects(process.env) ? null : prayerRequestMailto(process.env.PASTORAL_PRAYER_EMAIL, locale);
  return <main className="main-content"><div className={css.page}>
    <h1><LocalizedText id="pastoralPrayerRequest" /></h1>
    <section className={css.surface}>
      <p><LocalizedText id="pastoralPrayerInstructions" /></p>
      <p className={css.status}><LocalizedText id="pastoralPrayerPrivacy" /></p>
      {href ? <div className={css.controls}>
        <a className="primary-button" href={href}>
          <LocalizedText id="pastoralPrayerCompose" />
        </a>
      </div> : <p role="status"><LocalizedText id="pastoralPrayerUnavailable" /></p>}
    </section>
  </div></main>;
}
