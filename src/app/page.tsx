import { AppPageGate } from "@/components/app-page-gate";
import { CommunityHome } from "@/components/community-home";
import { readHomeBulletin } from "@/components/public-weekly-edition";
import { getHomePageData } from "@/lib/app-page-data";
import { homeAnnouncements, homeUpcomingEvents } from "@/lib/community-home";
import { HomeGroupPrayer } from "@/components/member-space/group-prayer-moment";
import { dailyPostcard, isSeed, type PostcardProgress } from "@/lib/daily-postcard";
import { spaceEnabled, spaceViewer } from "@/lib/supabase/member-space";
import { getHomeWidgets } from "@/lib/supabase/home-widgets";
import { yearEndPhotoToken } from "@/lib/year-end-photo-server";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export const dynamic = "force-dynamic";

// This is a read-only snapshot for the first paint. The postcard still rechecks
// on open, including when the optional home read times out or the day rolls over.
async function readWidgetData(today: string) {
  const [widgets, { user, supabase }] = await Promise.all([getHomeWidgets(), getRequestAuth()]);
  const challengeActor = spaceEnabled && user && widgets.memberId
    ? { account: user.id, member: widgets.memberId } : undefined;
  const base = { widgets, user, challengeActor };
  let challengeProgress: PostcardProgress | undefined;
  if (challengeActor && dailyPostcard(today)) {
    try {
      const { data, error } = await supabase.rpc("my_postcard_challenge", {
        expected_account: challengeActor.account, expected_member: challengeActor.member,
        p_day: today, p_done: null,
      }).abortSignal(AbortSignal.timeout(2000));
      // Keep the original postcard usable while SQL 170 or its API schema cache is pending.
      if (error?.code === "PGRST202" || error?.code === "42883") {
        return { ...base, challengeActor: undefined, challengeProgress: undefined };
      }
      if (!error && data && !data.error && Number.isInteger(data.marks) && data.marks >= 0 && data.marks <= 127 &&
          Number.isSafeInteger(data.garden) && data.garden >= 0 &&
          Number.isInteger(data.opened) && data.opened >= 0 && data.opened <= 31 &&
          Number.isInteger(data.stage) && data.stage >= 0 && data.stage <= 25 &&
          (data.stage === 0 ? data.seed === null : isSeed(data.seed))) {
        challengeProgress = { opened: data.opened, marks: data.marks, garden: data.garden, stage: data.stage, seed: data.seed };
      }
    } catch { /* A missing or slow garden must not block the rest of the home. */ }
  }
  return { ...base, challengeProgress };
}

export default async function HomePage() {
  const data = await getHomePageData();
  if (data.status !== "member-home") {
    return <AppPageGate data={data}>{() => null}</AppPageGate>;
  }

  // Reuse the current render's auth and member row. The reader itself stays
  // unmounted until the member asks to read a shared request.
  const [{ bulletin, state }, { widgets, user, challengeActor, challengeProgress }, viewer] = await Promise.all([
    readHomeBulletin(),
    readWidgetData(data.today),
    spaceEnabled && dailyPostcard(data.today)?.id === "prayer"
      ? spaceViewer().catch(() => "guest" as const) : null,
  ]);
  // Reuse the bounded 30-day home query. The agenda still shows only three rows.
  const previewLimit = 32;
  const events = homeUpcomingEvents(data.calendarEvents ?? [], bulletin?.calendar ?? null, data.today, previewLimit);

  const actor = viewer && typeof viewer !== "string" && viewer.account === user?.id && viewer.member === widgets.memberId ? viewer : null;
  return <CommunityHome
    key={user?.id + ":" + widgets.memberId}
    widgets={widgets}
    today={data.today}
    yearEndPhotoEnabled={Boolean(yearEndPhotoToken())}
    edition={bulletin ? { date: bulletin.date, title: bulletin.title } : null}
    editionState={state}
    recommendationSource={bulletin?.recommendation ?? null}
    calendarPartial={!data.calendarEvents || data.calendarEvents.length >= previewLimit || state === "unavailable" || events.length >= previewLimit}
    events={events.length > 0 || (data.calendarEvents && state !== "unavailable") ? events : null}
    announcements={homeAnnouncements(bulletin, data.today)}
    notes={data.memberStatusMessages}
    birthdays={data.birthdays}
    showCommunity={spaceEnabled}
    roomEnabled={spaceEnabled && process.env.ROLE_LAB_ENABLED !== "true"}
    challengeActor={challengeActor}
    challengeProgress={challengeProgress}
    prayerReader={actor ? <HomeGroupPrayer actor={actor} /> : undefined}
  />;
}
