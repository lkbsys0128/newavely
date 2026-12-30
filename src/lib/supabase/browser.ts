import { createBrowserClient } from "@supabase/ssr";
import { browserGeneration, sessionCookieOptions } from "@/lib/auth-generation";
import { getSupabaseEnv } from "@/lib/supabase/env";

export function createClient() {
  const { supabaseUrl, supabaseAnonKey } = getSupabaseEnv();
  return createBrowserClient(supabaseUrl, supabaseAnonKey,
    sessionCookieOptions(supabaseUrl, browserGeneration()));
}
