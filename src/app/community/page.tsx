import { notFound } from "next/navigation";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { SpacePage } from "@/components/member-space/pages";
import { spaceUuid } from "@/lib/member-space";
import { readHomeBulletin } from "@/components/public-weekly-edition";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { homeCalendarThrough, homeUpcomingEvents } from "@/lib/community-home";
import { getHomeCalendarEvents } from "@/lib/supabase/data";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";
export const metadata = { robots: { index: false, follow: false } };

async function readOverview() {
  const today = pacificCalendarToday();
  const { supabase } = await getRequestAuth();
  const [{ bulletin, state }, calendar] = await Promise.all([
    readHomeBulletin(),
    getHomeCalendarEvents(supabase, today, homeCalendarThrough(today)).catch(() => null),
  ]);
  const events = homeUpcomingEvents(calendar ?? [], bulletin?.calendar ?? null, today);
  return {
    today,
    worshipTime: bulletin?.date === today ? bulletin.time : undefined,
    events: events.length || (calendar && state !== "unavailable") ? events : null,
  };
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ kind?: string; session?: string; prayer?: string; attendance?: string }>;
}) {
  if (!spaceEnabled) notFound();
  const { kind, session, prayer, attendance } = await searchParams;
  const viewer = await spaceViewer();
  const route = {
    kind: kind === "group" || kind === "prayer" || kind === "worship" ? kind : undefined,
    session: typeof session === "string" && spaceUuid.test(session) ? session : undefined,
    prayer: typeof prayer === "string" && spaceUuid.test(prayer) ? prayer : undefined,
    attendance: typeof attendance === "string" && spaceUuid.test(attendance) ? attendance : undefined,
  };
  const overview = typeof viewer !== "string" && !route.session && !route.prayer && !route.attendance
    && (!route.kind || route.kind === "worship") ? await readOverview() : undefined;
  return (
    <SpacePage
      viewer={viewer}
      view="community"
      {...route}
      overview={overview}
    />
  );
}
