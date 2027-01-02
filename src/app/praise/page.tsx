import Link from "next/link";
import { GoogleSignIn } from "@/components/google-sign-in";
import { LocalizedText } from "@/components/language-provider";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import { upcomingSunday } from "@/lib/sermons";
import { seattleDate } from "@/lib/prayer-meetings";
import { PraiseReader } from "./reader";

export const dynamic = "force-dynamic";
export const metadata = { title: "찬양 플레이리스트 | Newavely", robots: { index: false } };

export default async function PraisePage({ searchParams }: { searchParams: Promise<{ date?: string; before?: string; song?: string }> }) {
  const { role, signedIn } = await getRenderNavigation();
  const { date, before, song } = await searchParams;
  const filter = typeof song === "string" && song.length <= 120 && !/[\p{Cc}]/u.test(song) ? song.trim() : "";
  const current = upcomingSunday(seattleDate());
  const day = typeof date === "string" && isSunday(date) ? date : current;
  const cursor = typeof before === "string" && isSunday(before) ? before : null;
  if (!role) return <main className="main-content">
    <h1><LocalizedText id="praiseTitle" /></h1>
    {signedIn ? <><p><LocalizedText id="mxPending" /></p>
      <Link href="/"><LocalizedText id="mxConnect" /></Link></> :
      <><p><LocalizedText id="praiseLogin" /></p><GoogleSignIn returnTo={"/praise?date=" + day} /></>}
  </main>;
  const { supabase } = await getRequestAuth();
  const { data, error } = await supabase.rpc("read_praise_playlists", { p_day: day, p_before: cursor, p_song: filter || null });
  return <main className="main-content">
    <PraiseReader filter={filter} day={day} current={current} archive={error ? null : data} cursor={cursor} />
  </main>;
}
