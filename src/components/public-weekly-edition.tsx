import "server-only";
import { bulletinEditionTag, cachedPublicRead } from "@/lib/supabase/cached-public-read";
import { hasSupabaseEnv } from "@/lib/supabase/env";
import { projectHomeBulletin, type HomeBulletin } from "@/lib/community-home";
import { WeeklyEditionLink } from "./weekly-edition";

const readPublishedHomeBulletin = cachedPublicRead(bulletinEditionTag, async supabase => {
  const { data, error } = await supabase.rpc("get_public_bulletin");
  if (error) throw new Error("Public bulletin unavailable");
  if (data == null) return null;
  const projected = projectHomeBulletin(data);
  if (!projected) throw new Error("Invalid public bulletin");
  return projected;
}, "public-home-bulletin-v3");

export async function readHomeBulletin(): Promise<{ bulletin: HomeBulletin | null; state: "ready" | "empty" | "unavailable" }> {
  try {
    if (!hasSupabaseEnv()) return { bulletin: null, state: "unavailable" };
    const bulletin = await readPublishedHomeBulletin();
    return { bulletin, state: bulletin ? "ready" : "empty" };
  } catch {
    return { bulletin: null, state: "unavailable" };
  }
}

export async function PublicWeeklyEdition() {
  const { bulletin, state } = await readHomeBulletin();
  return <WeeklyEditionLink date={bulletin?.date} state={state} />;
}
