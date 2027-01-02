import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { renderAccess } from "@/lib/supabase/individual-access";
import type { IndividualKey } from "@/lib/permission-center";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { hasRequestSessionCookie } from "@/lib/supabase/request-session";
import { createClient } from "@/lib/supabase/server";
import { getRenderMemberRow } from "@/lib/supabase/current-member-row";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { bulletinBucket, bulletinSummary, canManageBulletin, validBulletinDate, type Bulletin } from "@/lib/bulletin";
import { bulletinStaffForDate } from "@/lib/bulletin-content";
import { BulletinPage } from "@/components/bulletin-page";
import { PublicBulletinReader } from "@/components/public-bulletin-reader";
import { seattleDate } from "@/lib/prayer-meetings";
import { getPublicLinks, type PublicLink } from "@/lib/public-links";
import { getAnonymousLinks } from "@/lib/anonymous-links";
import { getAnonymousBulletin, type AnonymousBulletin } from "@/lib/supabase/public-bulletin";
import { isSunday } from "@/lib/weekly-worship";

export const dynamic = "force-dynamic";
export const maxDuration = 180;
export const metadata = { title: "주보 | Newavely" };

export default async function Page({ searchParams }: { searchParams: Promise<{ date?: string; worshipSync?: string }> }) {
  const params = await searchParams;
  const syncDate = params.worshipSync === "1" && typeof params.date === "string" && isSunday(params.date) ? params.date : undefined;
  let praiseTracks: import("@/lib/praise-playlist").PraiseTrack[] | undefined;
  let history: Bulletin[] = [];
  let latestDate = "";
  let bulletin: AnonymousBulletin | null = null;
  let reviewDate: string | undefined;
  let imageUrl = "";
  let canEdit = false;
  let access: IndividualKey[] = [];
  let error = "";
  let links: PublicLink[] = [];
  let linksError = "";
  let anonymous = false;
  try {
    if (!hasSupabaseEnv()) throw new Error("setup");
    const { supabase, user } = await hasRequestSessionCookie()
      ? await getRequestAuth() : { supabase: null, user: null };
    anonymous = !user;
    const [publicLinks, member, result] = await Promise.all([
      (supabase && user ? getPublicLinks(supabase) : getAnonymousLinks()).then(
        (data) => ({ data, error: "" }),
        () => ({ data: [], error: "링크를 불러오지 못했습니다. 잠시 후 다시 확인해주세요." }),
      ),
      supabase && user
        ? getRenderMemberRow(supabase, user.id)
        : Promise.resolve({ data: null, error: null }),
      supabase && user ? supabase.rpc("get_public_bulletin") : getAnonymousBulletin().then(data => ({ data, error: null })),
    ]);
    links = publicLinks.data;
    linksError = publicLinks.error;
    if (member.error) throw member.error;
    canEdit = canManageBulletin(member.data);
    if (result.error) throw result.error;
    bulletin = result.data as Bulletin | null;
    latestDate = bulletin?.event_date ?? "";
    if (user && !canEdit) access = await renderAccess();
    if (supabase && (canEdit || access.includes("bulletin") || access.includes("publish"))) {
      const past = await supabase.rpc("get_bulletin_history");
      if (past.error) throw past.error;
      history = (past.data ?? []) as Bulletin[];
      const latest = history.find((item) => item.event_date === latestDate);
      // Home's #songs and #apply fragments never reach the server. Keep the public
      // snapshot for publishers until they explicitly choose a dated draft.
      if (!canEdit && !access.includes("bulletin") && bulletin?.content) {
        if (latest?.draft_content) reviewDate = latestDate;
      } else {
        bulletin = latest ?? history[0] ?? bulletin;
      }
      if (params.date && validBulletinDate(params.date)) {
        bulletin = history.find((item) => item.event_date === params.date)
          ?? (syncDate && (canEdit || access.includes("bulletin")) ? null : bulletin);
      }
      // Preview and edit the same proposed defaults. Published snapshots stay intact.
      if (bulletin?.draft_content && bulletin.event_date.startsWith("2027-")) {
        const { event_date, draft_content } = bulletin;
        const sections = draft_content.sections.map(section => section.title === "섬기는 사람들"
          ? { ...section, rows: bulletinStaffForDate(section.rows, event_date) } : section);
        bulletin = { ...bulletin, draft_content: { ...draft_content, sections } };
      }
    }
    if (supabase && member.data && bulletin?.content && bulletin.published && bulletin.event_date === latestDate) {
      // Playlist access stays member-only. A missing release must not break the bulletin.
      try {
        const playlist = await supabase.rpc("read_praise_playlists", { p_day: latestDate, p_weeks: false });
        if (!playlist.error) praiseTracks = playlist.data?.selected?.tracks;
      } catch { /* Keep the bulletin's original links. */ }
    }
    if (bulletin?.image_path && (canEdit || bulletin.event_date === latestDate)) {
      const client = supabase ?? await createClient();
      const signed = await client.storage.from(bulletinBucket).createSignedUrl(bulletin.image_path, 3600);
      if (signed.error) throw signed.error;
      imageUrl = signed.data.signedUrl;
    }
  } catch {
    error = "주보를 불러오지 못했습니다. 잠시 후 새로고침해주세요.";
  }
  if (anonymous && !error && bulletin?.published && bulletin.content && !imageUrl) {
    return <main className="main-content bulletin-page"><PublicBulletinReader key={bulletin.event_date}
      title={bulletin.title} date={bulletin.event_date} content={bulletin.content} englishSermon={!!bulletin.hasEnglishSermon}
      memberSpace={spaceEnabled} links={links} linksError={linksError} /></main>;
  }
  return <main className="main-content bulletin-page"><BulletinPage praiseTracks={praiseTracks} anonymous={anonymous} viewer={spaceEnabled && !error ? (anonymous ? "guest" : await spaceViewer()) : undefined} key={(canEdit || access.includes("bulletin") ? syncDate : undefined) ?? bulletin?.event_date ?? "empty"} bulletin={bulletin} syncDate={syncDate} reviewDate={error ? undefined : reviewDate} history={error ? [] : history.map(bulletinSummary)} latestDate={latestDate} imageUrl={imageUrl} access={error ? [] : access} canEdit={canEdit && !error} error={error} today={seattleDate()} links={links} linksError={linksError} /></main>;
}
