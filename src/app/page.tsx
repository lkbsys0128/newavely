import { AppPageGate } from "@/components/app-page-gate";
import { CommunityHome } from "@/components/community-home";
import { readHomeBulletin } from "@/components/public-weekly-edition";
import { getHomePageData } from "@/lib/app-page-data";
import { homeAnnouncements, homeUpcomingEvents } from "@/lib/community-home";
import { HomeGroupPrayer } from "@/components/member-space/group-prayer-moment";
import { dailyPostcard } from "@/lib/daily-postcard";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { getHomeWidgets } from "@/lib/supabase/home-widgets";
import { yearEndPhotoToken } from "@/lib/year-end-photo-server";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const data = await getHomePageData();
  if (data.status !== "member-home") {
    return <AppPageGate data={data}>{() => null}</AppPageGate>;
  }

  // Reuse the current render's auth and member row. The reader itself stays
  // unmounted until the member asks to read a shared request.
  const [{ bulletin, state }, widgets, { user }, viewer] = await Promise.all([
    readHomeBulletin(),
    getHomeWidgets(),
    getRequestAuth(),
    spaceEnabled && dailyPostcard(data.today)?.id === "prayer"
      ? spaceViewer().catch(() => "guest" as const) : null,
  ]);
  const events = homeUpcomingEvents(data.calendarEvents ?? [], bulletin?.calendar ?? null, data.today);

  const actor = viewer && typeof viewer !== "string" && viewer.account === user?.id && viewer.member === widgets.memberId ? viewer : null;
  return <CommunityHome
    key={user?.id + ":" + widgets.memberId}
    widgets={widgets}
    today={data.today}
    yearEndPhotoEnabled={Boolean(yearEndPhotoToken())}
    edition={bulletin ? { date: bulletin.date, title: bulletin.title } : null}
    editionState={state}
    recommendationSource={bulletin?.recommendation ?? null}
    events={events.length > 0 || (data.calendarEvents && state !== "unavailable") ? events : null}
    announcements={homeAnnouncements(bulletin, data.today)}
    notes={data.memberStatusMessages}
    birthdays={data.birthdays}
    showCommunity={spaceEnabled}
    prayerReader={actor ? <HomeGroupPrayer actor={actor} /> : undefined}
  />;
}
