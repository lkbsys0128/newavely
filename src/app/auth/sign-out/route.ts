import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { generationCookie, isProjectSessionCookie } from "@/lib/auth-generation";
import { authReturnSignal } from "@/lib/auth-tab-sync";
import { getSupabaseEnv } from "@/lib/supabase/env";
import { roleLabCookie } from "@/lib/role-lab-config";

function reply(status: number) {
  return new Response(null, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}

export async function POST(request: Request) {
  const site = request.headers.get("sec-fetch-site");
  // Next.js can rebuild request.url using an internal hostname.
  const url = new URL(request.url);
  const origin = url.protocol + "//" + (request.headers.get("host") ?? url.host);
  if (request.headers.get("x-newavely") !== "sign-out" ||
      request.headers.get("origin") !== origin ||
      (site && site !== "same-origin")) {
    return reply(403);
  }

  try {
    const signal = AbortSignal.timeout(6000);
    const supabase = await createClient({ signal, requireCookieWrites: true });
    const { error } = await supabase.auth.signOut({ scope: "global" });
    if (error) return reply(503);

    const jar = await cookies();
    const { supabaseUrl } = getSupabaseEnv();
    for (const { name } of jar.getAll()) {
      if (isProjectSessionCookie(supabaseUrl, name) || name === "newavely-return" ||
          name === authReturnSignal || name === roleLabCookie) {
        jar.delete(name);
      }
    }
    jar.set(generationCookie, crypto.randomUUID().replaceAll("-", ""), {
      path: "/", secure: url.protocol === "https:", sameSite: "lax", maxAge: 400 * 86400,
    });
    return reply(204);
  } catch {
    return reply(503);
  }
}
