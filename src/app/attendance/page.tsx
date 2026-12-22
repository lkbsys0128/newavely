import { AppPageGate } from "@/components/app-page-gate";
import { AttendanceManager } from "@/components/dashboard";
import { getAppPageData } from "@/lib/app-page-data";
import { spaceEnabled } from "@/lib/supabase/member-space";
import { PrayerAttendanceTab } from "@/components/member-space/prayer-attendance-history";

export const dynamic = "force-dynamic";

export default async function AttendancePage({
  searchParams,
}: {
  searchParams: Promise<{ eventId?: string }>;
}) {
  const { eventId } = await searchParams;
  const data = await getAppPageData({ attendanceEventId: eventId, page: "attendance" });

  return (
    <AppPageGate data={data}>
      {(readyData) => (
        <AttendanceManager
          prayerAttendance={spaceEnabled && ["owner", "admin"].includes(readyData.user.role) ? (
            <PrayerAttendanceTab actor={{ account: readyData.user.id, member: readyData.currentMemberId }} />
          ) : null}
          user={readyData.user}
          attendanceDate={readyData.attendanceDate}
          attendanceTitle={readyData.attendanceTitle}
          attendanceEventId={readyData.attendanceEventId}
          attendanceEvents={readyData.attendanceEvents}
          attendanceExtraCounts={readyData.attendanceExtraCounts}
          members={readyData.members}
          groups={readyData.groups}
          globalStats={readyData.globalStats}
        />
      )}
    </AppPageGate>
  );
}
