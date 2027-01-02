import { renderAccess } from "@/lib/supabase/individual-access";
import { AppPageGate } from "@/components/app-page-gate";
import { CalendarPageContent } from "@/components/dashboard";
import { getAppPageData } from "@/lib/app-page-data";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { readPublicBulletinCalendar } from "@/lib/public-bulletin-calendar";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const data = await getAppPageData({ page: "calendar" });
  const delegated = data.status === "ready" && (await renderAccess()).includes("calendar");
  const bulletin = data.status === "ready" ? await readPublicBulletinCalendar() : { source: null, unavailable: false };

  return (
    <AppPageGate data={data}>
      {(readyData) => (
        <CalendarPageContent delegated={delegated} today={pacificCalendarToday()}
          user={readyData.user}
          members={readyData.members}
          groups={readyData.groups}
          attendanceEvents={readyData.attendanceEvents}
          calendarEvents={readyData.calendarEvents}
          bulletinCalendar={bulletin.source}
          bulletinCalendarUnavailable={bulletin.unavailable}
          globalStats={readyData.globalStats}
        />
      )}
    </AppPageGate>
  );
}
