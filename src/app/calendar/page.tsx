import { AppPageGate } from "@/components/app-page-gate";
import { CalendarPageContent } from "@/components/dashboard";
import { getAppPageData } from "@/lib/app-page-data";
import { readPublicBulletinCalendar } from "@/lib/public-bulletin-calendar";

export const dynamic = "force-dynamic";

export default async function CalendarPage() {
  const data = await getAppPageData({ page: "calendar" });
  const bulletin = data.status === "ready" ? await readPublicBulletinCalendar() : { source: null, unavailable: false };

  return (
    <AppPageGate data={data}>
      {(readyData) => (
        <CalendarPageContent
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
