import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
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
    "/((?!_next/static|_next/image|favicon.ico|manifest\\.webmanifest$|push-sw\\.js$|api/release-features$|\\.well-known/workflow/|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$|(?:bulletin|guide|prayer|prayer-request|links|privacy|api/seasonal-setting)?$).*)",
    { source: "/", has: [{ type: "header", key: "cookie" }] },
    { source: "/:page(bulletin|guide|prayer|prayer-request|links|privacy)", has: [{ type: "header", key: "cookie" }] },
    { source: "/api/seasonal-setting", has: [{ type: "header", key: "cookie" }] },
  ],
};
