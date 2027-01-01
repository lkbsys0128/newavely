import { MemberName } from "@/components/member-name";
import { TitleHelp } from "@/components/page-help-button";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import css from "../../worship/announcements/announcements.module.css";
import pastoral from "../pastoral.module.css";

const statusLabels = { needed: "pastoralCareNeeded", contacted: "pastoralCareContacted", prayer: "pastoralCarePrayer" } as const;
type Followup = { id: string; name: string; phone: string | null; status: keyof typeof statusLabels };

export default async function PastoralCarePage({ searchParams }: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  if (!(await getRenderNavigation()).access.includes("pastoral")) redirect("/");
  const { page: raw } = await searchParams;
  const page = typeof raw === "string" && /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : 1;
  const { supabase } = await getRequestAuth();
  const { data, error } = await supabase.rpc("pastoral_contacts", { p_page: page });
  if (error?.code === "42501") redirect("/");
  const list: Followup[] | null = !error && Array.isArray(data?.items) ? data.items : null;
  if (page > 1 && list?.length === 0) redirect("/pastoral/care");
  return <main className="main-content"><div className={css.page}>
    <Link href="/pastoral" prefetch={false}><LocalizedText id="pastoralTitle" /></Link>
    <h1><LocalizedText id="pastoralCare" /><TitleHelp /></h1>
    {!list ? <p role="alert"><LocalizedText id="pastoralUnavailable" /></p>
      : list.length === 0 ? <p><LocalizedText id="pastoralCareEmpty" /></p>
      : <ul className={css.list}>{list.map(person => {
        const phone = person.phone?.trim();
        const callable = phone && /^\+?[0-9() .-]{7,30}$/.test(phone);
        return <li className={pastoral.contactRow} key={person.id}>
          <div><strong><MemberName id={person.id} name={person.name} /></strong><small><LocalizedText id={statusLabels[person.status]} /></small></div>
          {callable && <a className={pastoral.contactCall} href={`tel:${phone.replace(/[^+\d]/g, "")}`}><span>{phone}</span><LocalizedText id="pastoralCareCall" /></a>}
        </li>;
      })}</ul>}
    {list && (page > 1 || data.hasNext) && <nav className={css.controls}>
      {page > 1 && <Link className="secondary-button" href={`/pastoral/care?page=${page - 1}`} prefetch={false}>
        <LocalizedText id="prayerPrevPage" />
      </Link>}
      {data.hasNext && <Link className="secondary-button" href={`/pastoral/care?page=${page + 1}`} prefetch={false}>
        <LocalizedText id="prayerNextPage" />
      </Link>}
    </nav>}
  </div></main>;
}
