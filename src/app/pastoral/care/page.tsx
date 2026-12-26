import Link from "next/link";
import { redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import css from "../../worship/announcements/announcements.module.css";

const statusLabels = { needed: "pastoralCareNeeded", contacted: "pastoralCareContacted", prayer: "pastoralCarePrayer" } as const;
type Followup = { id: string; name: string; phone: string | null; status: keyof typeof statusLabels };

export default async function PastoralCarePage() {
  if (!(await getRenderNavigation()).access.includes("pastoral")) redirect("/");
  const { supabase } = await getRequestAuth();
  const { data, error } = await supabase.rpc("pastoral_followups");
  if (error?.code === "42501") redirect("/");
  const list: Followup[] = Array.isArray(data) ? data : [];
  return <main className="main-content"><div className={css.page}>
    <Link href="/pastoral" prefetch={false}><LocalizedText id="pastoralTitle" /></Link>
    <h1><LocalizedText id="pastoralCare" /></h1>
    {error ? <p role="alert"><LocalizedText id="pastoralUnavailable" /></p>
      : list.length === 0 ? <p><LocalizedText id="pastoralCareEmpty" /></p>
      : <ul className={css.list}>{list.map(person => {
        const phone = person.phone?.trim();
        const callable = phone && /^\+?[0-9() .-]{7,30}$/.test(phone);
        return <li className={css.surface} key={person.id}>
          <strong>{person.name}</strong><small><LocalizedText id={statusLabels[person.status]} /></small>
          {callable && <a href={`tel:${phone.replace(/[^+\d]/g, "")}`}>{phone}</a>}
        </li>;
      })}</ul>}
  </div></main>;
}
