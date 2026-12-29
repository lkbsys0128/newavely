import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { spaceReturnPath } from "@/lib/member-space";
import { authReturnSignal } from "@/lib/auth-tab-sync";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const requestUrl = new URL(request.url);
  const code = requestUrl.searchParams.get("code");

  const jar = await cookies();
  const destination = spaceReturnPath(jar.get("newavely-return")?.value);
  jar.delete("newavely-return");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (error) {
      const redirectUrl = new URL("/", request.url);
      redirectUrl.searchParams.set("auth_error", error.message);
      return NextResponse.redirect(redirectUrl);
    }
    jar.set(authReturnSignal, "1", {
      path: "/", sameSite: "lax", secure: requestUrl.protocol === "https:", maxAge: 60,
    });
  }

  return NextResponse.redirect(new URL(code ? destination : "/", request.url));
}
