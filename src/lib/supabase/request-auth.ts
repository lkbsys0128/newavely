import "server-only";
import { cache } from "react";
import { createClient } from "./server";

// React cache is limited to one server render, not shared between user sessions.
export const getRequestAuth = cache(async () => {
  const supabase = await createClient();
  const { data: { user }, error } = await supabase.auth.getUser();
  return { supabase, user, error };
});
