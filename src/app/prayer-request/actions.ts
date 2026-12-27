"use server";

import { z } from "zod";
import type { MessageKey } from "@/lib/i18n";
import { createServiceRoleClient } from "@/lib/supabase/service-role";

const requestId = z.string().uuid();
const message = z.string().trim().min(1).max(1200);
const request = z.discriminatedUnion("named", [
  z.strictObject({ id: requestId, named: z.literal(false), message }),
  z.strictObject({ id: requestId, named: z.literal(true), name: z.string().trim().min(1).max(80), message }),
]);

export async function submitPrayerTeamRequest(input: unknown): Promise<{ error?: MessageKey }> {
  const parsed = request.safeParse(input);
  if (!parsed.success) return { error: "pastoralPrayerInvalid" };
  const { data } = parsed;
  try {
    const { error } = await createServiceRoleClient().rpc("submit_prayer_team_request", {
      p_id: data.id, p_named: data.named, p_name: data.named ? data.name : null, p_message: data.message,
    });
    if (!error) return {};
    if (error.message === "intake_limit") return { error: "pastoralPrayerBusy" };
  } catch {
    // Avoid logging user-submitted prayer requests or database error details.
  }
  return { error: "pastoralPrayerFailed" };
}
