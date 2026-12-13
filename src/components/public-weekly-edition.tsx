import "server-only";
import { createClient } from "@/lib/supabase/server";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { validBulletinDate } from "@/lib/bulletin";
import { WeeklyEditionLink } from "./weekly-edition";

export async function readEdition(): Promise<{ date?: string; state?: "empty" | "unavailable" }> {
  try {
    if (!hasSupabaseEnv()) return { state: "unavailable" };
    const supabase = await createClient();
    // Use the same public snapshot as /bulletin, never history, drafts or service-role reads.
    const { data, error } = await supabase.rpc("get_public_bulletin");
    if (error) return { state: "unavailable" };
    if (!data) return { state: "empty" };
    const date = typeof data.event_date === "string" ? data.event_date : "";
    if (!validBulletinDate(date)) return { state: "unavailable" };
    return { date };
  } catch {
    return { state: "unavailable" };
  }
}

export async function PublicWeeklyEdition() {
  const edition = await readEdition();
  return <WeeklyEditionLink {...edition} />;
}
