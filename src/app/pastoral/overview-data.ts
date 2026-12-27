import "server-only";
import { completedAttendanceRange } from "@/lib/attendance-followup";
import { pastoralLists, prayerWeek, type PastoralMember } from "@/lib/pastoral-overview";
import { allowed } from "@/lib/permission-center";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";

type Client = Awaited<ReturnType<typeof getRequestAuth>>["supabase"];
type Navigation = Awaited<ReturnType<typeof getRenderNavigation>>;

async function careLists(db: Client, today: string, viewer: Navigation) {
  const { start, end } = completedAttendanceRange(today, 12);
  let query = db.from("members").select(
    "id,name,status,group_id,groups!members_group_id_fkey(name)," +
    "attendance_records!attendance_records_member_id_fkey(status,attendance_events!inner(event_date))",
    { count: "exact" },
  ).in("status", ["active", "care", "new"])
    .or("email.is.null,email.not.ilike.%@merged.local")
    .or("custom_fields->>test_account.is.null,custom_fields->>test_account.neq.true")
    .eq("attendance_records.attendance_events.title", "주일 예배")
    .gte("attendance_records.attendance_events.event_date", start)
    .lte("attendance_records.attendance_events.event_date", end);
  // The attendance read policy alone does not restrict staff to their led groups.
  if (viewer.role === "staff") {
    if (!viewer.inboxMember) return null;
    const groups = await db.from("groups").select("id").eq("leader_member_id", viewer.inboxMember);
    if (groups.error) return null;
    if (!groups.data.length) return pastoralLists([], today);
    query = query.in("group_id", groups.data.map(group => group.id));
  }
  const { data, count, error } = await query;
  if (error || !data || data.length !== count) return null;
  return pastoralLists(data as unknown as PastoralMember[], today);
}

async function assigned(db: Client) {
  const { data, error } = await db.rpc("pastoral_followups");
  if (error || !Array.isArray(data)) return null;
  // The RPC identifies follow-ups, not members. Repeated names may be different people.
  const names = new Set(data.map(item => item.name));
  const scope = data.length === 50 ? "recent" : names.size === data.length ? "people" : "records";
  return {
    total: data.length,
    needed: data.filter(item => item.status === "needed").length,
    scope,
  };
}

async function requests(db: Client, today: string) {
  const { data, error } = await db.rpc("read_prayer_team_requests", { p_before: null }).select("received_at");
  if (error || !Array.isArray(data)) return null;
  return prayerWeek(data, today);
}

// Keep unavailable panels distinct from empty results and never pass raw rows to the client.
export async function overviewData(db: Client, viewer: Navigation, today: string, day: string) {
  const { role, access } = viewer;
  const showCare = role && ["owner", "admin", "leader", "staff"].includes(role);
  const showTeam = role && (allowed(role, "prayerTeam") || access.includes("prayerTeam"));
  const [ads, lists, contacts, week] = await Promise.all([
    db.rpc("read_weekly_announcements", { p_day: day }),
    showCare ? careLists(db, today, viewer).catch(() => null) : undefined,
    access.includes("pastoral") ? assigned(db).catch(() => null) : undefined,
    showTeam ? requests(db, today).catch(() => null) : undefined,
  ]);
  return { approved: ads.error || !ads.data ? null : Boolean(ads.data.approved), lists, contacts, week };
}
