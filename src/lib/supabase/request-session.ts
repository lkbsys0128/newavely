import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { isProjectSessionCookie } from "@/lib/auth-generation";
import { getSupabaseEnv } from "@/lib/supabase/env";

// Cookie presence only selects the auth path. It never authorizes a request.
export const hasRequestSessionCookie = cache(async () => {
  const { supabaseUrl } = getSupabaseEnv();
  return (await cookies()).getAll().some(({ name }) => isProjectSessionCookie(supabaseUrl, name));
});
