import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";
import { isProjectSessionCookie } from "@/lib/auth-generation";
import { localeCookie, parseLocale } from "@/lib/i18n";
import { parseTextSize, textSizeCookie } from "@/lib/text-size";
import { publicBulletinPath } from "@/lib/public-bulletin-route";

export async function middleware(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if ((request.method === "GET" || request.method === "HEAD") && (pathname === "/bulletin" || pathname === publicBulletinPath)) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const personalized = !supabaseUrl || request.cookies.getAll().some(({ name }) => isProjectSessionCookie(supabaseUrl, name)) ||
      parseLocale(request.cookies.get(localeCookie)?.value) !== "ko" ||
      parseTextSize(request.cookies.get(textSizeCookie)?.value) !== "default";
    if ((pathname === "/bulletin" && !search && !personalized) || (pathname === publicBulletinPath && personalized)) {
      const target = request.nextUrl.clone();
      target.pathname = pathname === "/bulletin" ? publicBulletinPath : "/bulletin";
      const response = NextResponse.redirect(target);
      // The same incoming URL can have an authenticated document or a guest redirect.
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
    if (pathname === publicBulletinPath || !personalized) return NextResponse.next();
  }
  // This callback uses a scoped request capability, not a browser cookie session.
  if (request.nextUrl.pathname === "/api/prayer-agent/mcp") return NextResponse.next();
  // Sign-out handles its own session cookies and deadline. Don't refresh the
  // session here first or return a competing refresh cookie on this response.
  if (request.method === "POST" && request.nextUrl.pathname === "/auth/sign-out") return NextResponse.next();
  return updateSession(request);
}

export const config = {
  // The static web manifest, icons and public release snapshot contain no session-dependent data.
  // Do not invoke Supabase auth just to fetch installation or release metadata.
  // For HTML/API routes, only the exact public allowlist can skip refresh,
  // and only when the request has no cookies.
  // Match any Cookie header so chunked sessions and custom cookie names still work.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest$|push-sw\\.js$|api/release-features$|\\.well-known/workflow/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|(?:bulletin(?:/public)?|guide|prayer|prayer-request|links|privacy|api/seasonal-setting)?$).*)",
    { source: "/", has: [{ type: "header", key: "cookie" }] },
    "/bulletin",
    { source: "/bulletin/public", has: [{ type: "header", key: "cookie" }] },
    { source: "/:page(guide|prayer|prayer-request|links|privacy)", has: [{ type: "header", key: "cookie" }] },
    { source: "/api/seasonal-setting", has: [{ type: "header", key: "cookie" }] },
  ],
};
