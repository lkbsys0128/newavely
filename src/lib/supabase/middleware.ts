import { createServerClient, isChunkLike } from "@supabase/ssr";
import { generationCookie, sessionCookieName, sessionCookieOptions } from "@/lib/auth-generation";
import { NextResponse, type NextRequest } from "next/server";
import { hasSupabaseEnv, getSupabaseEnv } from "@/lib/supabase/env";

export async function updateSession(request: NextRequest) {
  if (!hasSupabaseEnv()) {
    return NextResponse.next({ request });
  }

  const { supabaseUrl, supabaseAnonKey } = getSupabaseEnv();
  const generation = request.cookies.get(generationCookie)?.value;

  if (request.method === "GET" && request.nextUrl.pathname === "/auth/callback" && request.nextUrl.searchParams.get("code")) {
    // Let the PKCE exchange be the only session writer. Keep chunk names so
    // the SDK can expire surplus chunks on success, but don't refresh the old
    // values in either middleware or the callback. A failed exchange must
    // leave the browser's existing session untouched.
    const key = sessionCookieName(supabaseUrl, generation);
    for (const { name } of request.cookies.getAll()) {
      if (isChunkLike(name, key)) request.cookies.set(name, "");
    }
    const response = NextResponse.next({ request });
    response.headers.set("Cache-Control", "private, no-store");
    return response;
  }

  let response = NextResponse.next({ request });
  const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
    ...sessionCookieOptions(supabaseUrl, generation),
    cookies: {
      getAll() {
        // Refreshing an old session can emit SIGNED_OUT. Only the OAuth
        // exchange or explicit logout should consume a pending PKCE verifier.
        return request.cookies.getAll().filter(({ name }) => !/-code-verifier(?:\.\d+)?$/.test(name));
      },
      setAll(cookiesToSet, headers = {}) {
        for (const { name, value, options } of cookiesToSet) {
          if (options.maxAge === 0) request.cookies.delete(name);
          else request.cookies.set(name, value);
        }
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        for (const [name, value] of Object.entries(headers)) response.headers.set(name, value);
      },
    },
  });

  await supabase.auth.getUser();
  return response;
}
