import "server-only";
import { bulletinEditionTag, cachedPublicRead } from "@/lib/supabase/cached-public-read";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { validBulletinDate } from "@/lib/bulletin";
import { WeeklyEditionLink } from "./weekly-edition";

const readPublishedDate = cachedPublicRead(bulletinEditionTag, async supabase => {
  // Project only the date from the public snapshot used by /bulletin.
  const { data, error } = await supabase.rpc("get_public_bulletin");
  if (error) throw new Error("Public bulletin unavailable");
  if (data == null) return null;
  const date: unknown = data.event_date;
  if (typeof date !== "string" || !validBulletinDate(date)) {
    throw new Error("Invalid public bulletin date");
  }
  return date;
});

export async function readEdition(): Promise<{ date?: string; state?: "empty" | "unavailable" }> {
  try {
    if (!hasSupabaseEnv()) return { state: "unavailable" };
    const date = await readPublishedDate();
    return date ? { date } : { state: "empty" };
  } catch {
    return { state: "unavailable" };
  }
}

export async function PublicWeeklyEdition() {
  const edition = await readEdition();
  return <WeeklyEditionLink {...edition} />;
}
