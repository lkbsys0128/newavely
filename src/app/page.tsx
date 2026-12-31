import { AppPageGate } from "@/components/app-page-gate";
import { CommunityHome } from "@/components/community-home";
import { readHomeBulletin } from "@/components/public-weekly-edition";
import { getHomePageData } from "@/lib/app-page-data";
import { homeAnnouncements, homeUpcomingEvents } from "@/lib/community-home";
import { spaceEnabled } from "@/lib/supabase/member-space";
import { getHomeWidgets } from "@/lib/supabase/home-widgets";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  const data = await getHomePageData();
  if (data.status !== "member-home") {
    return <AppPageGate data={data}>{() => null}</AppPageGate>;
  }

  const [{ bulletin, state }, widgets] = await Promise.all([readHomeBulletin(), getHomeWidgets()]);
  const events = homeUpcomingEvents(data.calendarEvents ?? [], bulletin?.calendar ?? null, data.today);

  return <CommunityHome
    key={widgets.memberId}
    widgets={widgets}
    today={data.today}
    edition={bulletin ? { date: bulletin.date, title: bulletin.title } : null}
    editionState={state}
    recommendationSource={bulletin?.recommendation ?? null}
    events={events.length > 0 || (data.calendarEvents && state !== "unavailable") ? events : null}
    announcements={homeAnnouncements(bulletin, data.today)}
    notes={data.memberStatusMessages}
    birthdays={data.birthdays}
    showCommunity={spaceEnabled}
  />;
}
