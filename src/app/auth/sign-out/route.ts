import { createClient } from "@/lib/supabase/server";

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
    return reply(error ? 503 : 204);
  } catch {
    return reply(503);
  }
}
