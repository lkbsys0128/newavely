import "server-only";
import { cache } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { isIndividualKey, type IndividualKey } from "../permission-center";
import { getRequestAuth } from "@/lib/supabase/request-auth";

export async function readIndividualAccess(supabase: SupabaseClient): Promise<IndividualKey[]> {
  const { data, error } = await supabase.rpc("my_individual_permissions");
  return !error && Array.isArray(data) ? data.filter(isIndividualKey) : [];
}

// Layout and page share this read for one render. Actions always read again.
export const renderAccess = cache(async (): Promise<IndividualKey[]> => {
  const { user, supabase } = await getRequestAuth();
  return user ? readIndividualAccess(supabase) : [];
});
