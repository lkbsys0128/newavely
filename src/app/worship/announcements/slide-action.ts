"use server";

import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import { canUseSlidePreview } from "./slide-access";

// Read only. Recheck the same approval with the viewer's credentials immediately
// before handing over a local export. Draft copy never leaves the browser.
export async function checkSlideApproval(day: string, revision: number) {
  try {
    if (typeof day !== "string" || !isSunday(day) || !Number.isSafeInteger(revision) ||
        revision < 1 || !(await canUseSlidePreview())) return "denied";
    const { supabase } = await getRequestAuth();
    const { data, error } = await supabase.rpc("read_weekly_announcements", { p_day: day });
    if (error || !data) return "denied";
    return data.day === day && data.revision === revision && data.approved === true &&
      !!data.approvedAt ? "ok" : "changed";
  } catch {
    return "denied";
  }
}

// This check only allows refreshing a private workspace. Export and staging
// always use checkSlideApproval, even if the local project says it was approved.
export async function readSlideSource(day: string) {
  try {
    if (typeof day !== "string" || !isSunday(day) || !(await canUseSlidePreview())) return null;
    const { supabase } = await getRequestAuth();
    const { data, error } = await supabase.rpc("read_weekly_announcements", { p_day: day });
    return !error && data?.day === day && Number.isSafeInteger(data.revision) && Array.isArray(data.rows)
      ? data as import("@/lib/announcements").WeekAnnouncements : null;
  } catch { return null; }
}
