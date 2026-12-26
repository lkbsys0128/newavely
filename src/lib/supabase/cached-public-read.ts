import "server-only";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { unstable_cache } from "next/cache";
import { readRoleLabConfig } from "@/lib/role-lab-config";
import { getSupabaseEnv } from "./env";

export const seasonalSettingTag = "public-seasonal-setting";
export const bulletinEditionTag = "public-bulletin-edition";
export const publicLinksTag = "public-important-links";

export function cachedPublicRead<T>(tag: string, read: (supabase: SupabaseClient) => Promise<T>, cacheKey = tag) {
  return () => {
    readRoleLabConfig(process.env);
    const { supabaseUrl, supabaseAnonKey } = getSupabaseEnv();
    // The cache is shared by visitors. Do not use a request client or forward a session.
    return unstable_cache(() => read(createClient(supabaseUrl, supabaseAnonKey, {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
      // Cache only the validated projection returned by read, after errors have been checked.
      global: { fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }) },
    })), [cacheKey, supabaseUrl], { tags: [tag], revalidate: 60 })();
  };
}
