import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";

export async function readCurrentMemberRow(supabase: SupabaseClient, authUserId: string) {
  return supabase.from("members").select("id, group_id, role, status")
    .eq("auth_user_id", authUserId).maybeSingle();
}

// Reuse only inside one RSC render. Mutations use the uncached reader above.
// Both client identity and user ID participate in React's request-local cache key.
export const getRenderMemberRow = cache(readCurrentMemberRow);
