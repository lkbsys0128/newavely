import { redirect } from "next/navigation";
import { PublicBulletinReader } from "@/components/public-bulletin-reader";
import { getAnonymousLinks } from "@/lib/anonymous-links";
import { liveBulletinPath } from "@/lib/public-bulletin-route";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { getAnonymousBulletin } from "@/lib/supabase/public-bulletin";
import { spaceEnabled } from "@/lib/supabase/member-space";

// This URL is deliberately cookie-free, including the shared root layout.
// Vercel serves the Next.js ISR document independently of interactive /bulletin.
export const dynamic = "force-static";
export const revalidate = 60;
export const metadata = {
  title: "주보 | Newavely",
  alternates: { canonical: "https://newavely.com/bulletin" },
};

export default async function PublicBulletinPage() {
  if (!hasSupabaseEnv()) redirect(liveBulletinPath);
  const [bulletin, publicLinks] = await Promise.all([
    getAnonymousBulletin().catch(() => null),
    getAnonymousLinks().then(links => ({ links, error: "" }), () => ({
      links: [], error: "링크를 불러오지 못했습니다. 잠시 후 다시 확인해주세요.",
    })),
  ]);
  // The interactive route already handles empty editions, failures and image signing.
  // Never place a signed Storage URL in an ISR document.
  if (!bulletin?.content || bulletin.image_path) redirect(liveBulletinPath);
  return <main className="main-content bulletin-page"><PublicBulletinReader
    key={bulletin.event_date} title={bulletin.title} date={bulletin.event_date} content={bulletin.content}
    englishSermon={!!bulletin.hasEnglishSermon} memberSpace={spaceEnabled}
    links={publicLinks.links} linksError={publicLinks.error} /></main>;
}
