"use server";

import { graduationNames } from "@/lib/new-family-graduates";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import type { MessageKey } from "@/lib/i18n";

export async function readAnnouncementGraduates(day: string): Promise<{ names: string[] } | { error: MessageKey }> {
  if (typeof day !== "string" || !isSunday(day)) return { error: "adsInvalid" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "adsWriteDenied" };
    const { data, error } = await supabase.rpc("read_announcement_graduates", { p_day: day });
    if (error?.code === "42501") return { error: "adsWriteDenied" };
    const parsed = graduationNames.safeParse(data);
    if (error || !parsed.success || parsed.data.month !== day.slice(0, 7)) return { error: "adsOperationFailed" };
    return { names: parsed.data.names };
  } catch { return { error: "adsOperationFailed" }; }
}
