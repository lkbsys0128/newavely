import { validBulletinDate } from "@/lib/bulletin";
import { renderAccess } from "@/lib/supabase/individual-access";
import { AppPageGate } from "@/components/app-page-gate";
import { CalendarPageContent } from "@/components/dashboard";
import { getAppPageData } from "@/lib/app-page-data";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { readPublicBulletinCalendar } from "@/lib/public-bulletin-calendar";

export const dynamic = "force-dynamic";

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ date?: string | string[] }> }) {
  const [data, { date }] = await Promise.all([getAppPageData({ page: "calendar" }), searchParams]);
  const selectedDate = typeof date === "string" && validBulletinDate(date) ? date : undefined;
  const delegated = data.status === "ready" && (await renderAccess()).includes("calendar");
  const bulletin = data.status === "ready" ? await readPublicBulletinCalendar() : { source: null, unavailable: false };

  return (
    <AppPageGate data={data}>
      {(readyData) => (
        <CalendarPageContent key={selectedDate ?? "today"} delegated={delegated} today={pacificCalendarToday()} selectedDate={selectedDate}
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
