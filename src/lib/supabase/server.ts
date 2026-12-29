import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { generationCookie, sessionCookieOptions } from "@/lib/auth-generation";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { readRoleLabConfig } from "@/lib/role-lab-config";

export async function createClient(options?: { signal?: AbortSignal; requireCookieWrites?: boolean }) {
  readRoleLabConfig(process.env);
  const cookieStore = await cookies();
  const { supabaseUrl, supabaseAnonKey } = getSupabaseEnv();

  return createServerClient(supabaseUrl, supabaseAnonKey, {
    ...sessionCookieOptions(supabaseUrl, cookieStore.get(generationCookie)?.value),
    ...(options?.signal && {
      global: { fetch: (url, init) => fetch(url, { ...init, signal: options.signal, cache: "no-store" }) },
    }),
    cookies: {
      getAll() {
        return cookieStore.getAll();
      },
      setAll(cookiesToSet) {
        try {
          cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
        } catch (error) {
          if (options?.requireCookieWrites) throw error;
          // Server Components cannot always write cookies; middleware refreshes sessions.
        }
      },
    },
  });
}
