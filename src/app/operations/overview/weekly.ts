import "server-only";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { upcomingSunday } from "@/lib/sermons";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { steps, type Week } from "@/lib/weekly-worship";
import { worshipTaskProgress } from "@/lib/worship-progress";

async function newcomers() {
  const { supabase } = await getRequestAuth();
  // Discard partial results if PostgREST caps the response.
  const { data, count, error } = await supabase.from("new_family_applicants")
    .select("status", { count: "exact" }).neq("status", "archived").limit(1000);
  if (error || !data || count !== data.length) return null;
  const totals = { fresh: 0, contacted: 0, attending: 0, completed: 0 };
  for (const row of data) {
    switch (row.status) {
      case "new": totals.fresh++; break;
      case "contacted": totals.contacted++; break;
      case "week_1": case "week_2": case "week_3": totals.attending++; break;
      case "completed": totals.completed++; break;
      default: return null;
    }
  }
  return totals;
}

async function preparation() {
  const { supabase } = await getRequestAuth();
  const day = upcomingSunday(pacificCalendarToday());
  const { data, error } = await supabase.rpc("worship_week", { p_day: day });
  const week = data as Week | null;
  if (error || week?.day !== day || !week.tasks) return null;
  const states = steps.map(key => worshipTaskProgress(week, key));
  return {
    day, total: steps.length,
    done: states.filter(state => state === "done").length,
    review: states.filter(state => state === "review").length,
  };
}

export async function readWeeklyOverview() {
  const nav = await getRenderNavigation().catch(() => null);
  const family = nav?.items.some(item => item.href === "/new-family") ?? false;
  const worship = nav?.items.find(item => item.href === "/worship");
  const fullWeek = worship && !worship.worshipTeams && !worship.duties &&
    (nav?.role === "owner" || nav?.role === "admin" || nav?.role === "leader");
  const [applicants, service] = await Promise.all([
    family ? newcomers().catch(() => null) : null,
    fullWeek ? preparation().catch(() => null) : null,
  ]);
  return { family, worship: Boolean(worship), applicants, service };
}

export type WeeklyOverview = Awaited<ReturnType<typeof readWeeklyOverview>>;
