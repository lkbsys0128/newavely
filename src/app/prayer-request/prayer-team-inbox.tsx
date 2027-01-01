import Link from "next/link";
import { z } from "zod";
import { translate, type Locale } from "@/lib/i18n";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import styles from "./prayer-request.module.css";

const pageSize = 20;
const requestId = z.string().uuid();
const rowsSchema = z.array(z.object({
  id: requestId, received_at: z.string(), requester_name: z.string().nullable(), message: z.string(),
}));

export async function PrayerTeamInbox({ locale, before }: { locale: Locale; before?: string | string[] }) {
  const cursor = requestId.safeParse(before);
  const { supabase, user } = await getRequestAuth();
  if (!user) return null;
  const { data, error } = await supabase.rpc("read_prayer_team_requests", { p_before: cursor.success ? cursor.data : null });
  // A grant may have been revoked after the page checked access.
  if (error?.code === "42501") return null;
  const parsed = rowsSchema.safeParse(data);
  const t = (key: Parameters<typeof translate>[1]) => translate(locale, key);
  const date = new Intl.DateTimeFormat(locale === "ko" ? "ko-KR" : "en-US", {
    dateStyle: "medium", timeStyle: "short", hour12: true, timeZone: "America/Los_Angeles",
  });
  const rows = parsed.success ? parsed.data.slice(0, pageSize) : [];
  const next = parsed.success && parsed.data.length > pageSize ? rows.at(-1)?.id : undefined;

  return <section className={styles.inbox} lang={locale} aria-labelledby="prayer-team-inbox">
    <h2 id="prayer-team-inbox">{t("pastoralPrayerInboxHeading")}</h2>
    {error || !parsed.success ? <p role="status">{t("pastoralPrayerInboxFailed")}</p>
      : rows.length === 0 ? <p>{t("pastoralPrayerInboxEmpty")}</p>
      : <ul>{rows.map(row => <li key={row.id}>
        <details>
          <summary className={styles.inboxMeta}>
            <time dateTime={row.received_at}>{date.format(new Date(row.received_at))}</time>
            <strong>{row.requester_name ?? t("pastoralPrayerAnonymous")}</strong>
          </summary>
          <p>{row.message}</p>
        </details>
      </li>)}</ul>}
    {(cursor.success || next) && <nav aria-label={t("pastoralPrayerInboxHeading")} className={styles.inboxLinks}>
      {cursor.success && <Link href="/prayer-request#prayer-team-inbox" prefetch={false}>{t("pastoralPrayerInboxNewest")}</Link>}
      {next && <Link href={`/prayer-request?before=${next}#prayer-team-inbox`} prefetch={false}>{t("pastoralPrayerInboxOlder")}</Link>}
    </nav>}
  </section>;
}
