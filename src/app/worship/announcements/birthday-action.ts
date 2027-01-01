"use server";

import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { isSunday } from "@/lib/weekly-worship";
import type { MessageKey } from "@/lib/i18n";

const birthdays = z.strictObject({
  month: z.string(),
  names: z.array(z.string().trim().min(1).regex(/^[^\r\n]+$/)),
});

export async function readAnnouncementBirthdays(day: string): Promise<{ names: string[] } | { error: MessageKey }> {
  if (typeof day !== "string" || !isSunday(day)) return { error: "adsInvalid" };
  try {
    const { supabase, user } = await getRequestAuth();
    if (!user) return { error: "adsWriteDenied" };
    const { data, error } = await supabase.rpc("read_announcement_birthdays", { p_day: day });
    if (error?.code === "42501") return { error: "adsWriteDenied" };
    const parsed = birthdays.safeParse(data);
    if (error || !parsed.success || parsed.data.month !== day.slice(0, 7)) return { error: "adsOperationFailed" };
    return { names: parsed.data.names };
  } catch { return { error: "adsOperationFailed" }; }
}
