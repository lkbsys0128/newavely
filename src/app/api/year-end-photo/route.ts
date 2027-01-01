import { getRequestAuth } from "@/lib/supabase/request-auth";
import { readCurrentMemberRow } from "@/lib/supabase/current-member-row";
import { isRegisteredMember } from "@/lib/registration-access";
import { pacificCalendarToday } from "@/lib/bulletin-calendar";
import { isYearEndBannerDate } from "@/lib/year-end-banner";
import { yearEndPhotoBytes, yearEndPhotoEndpoint, yearEndPhotoToken } from "@/lib/year-end-photo-server";

export const dynamic = "force-dynamic";

const headers = {
  "Cache-Control": "private, no-store, max-age=0",
  "Vary": "Cookie",
  "X-Content-Type-Options": "nosniff",
  "Cross-Origin-Resource-Policy": "same-origin",
};

function unavailable(status = 404) {
  return new Response(null, { status, headers });
}

export async function GET(request: Request) {
  const token = yearEndPhotoToken();
  if (!token || !isYearEndBannerDate(pacificCalendarToday())) return unavailable();
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin" && site !== "none") return unavailable();
  try {
    const { user, supabase, error } = await getRequestAuth();
    if (!user || error) return unavailable();
    const { data, error: memberError } = await readCurrentMemberRow(supabase, user.id);
    if (memberError || !isRegisteredMember(data)) return unavailable();

    // One bounded, authenticated read; never share a member-dependent cache.
    const result = await fetch(yearEndPhotoEndpoint, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(5000),
    });
    if (!result.ok || result.headers.get("content-type") !== "image/webp" ||
        Number(result.headers.get("content-length")) !== yearEndPhotoBytes) return unavailable(503);
    const bytes = await result.arrayBuffer();
    const signature = new Uint8Array(bytes);
    if (bytes.byteLength !== yearEndPhotoBytes ||
        String.fromCharCode(...signature.subarray(0, 4)) !== "RIFF" ||
        String.fromCharCode(...signature.subarray(8, 12)) !== "WEBP") return unavailable(503);
    return new Response(bytes, { headers: { ...headers, "Content-Type": "image/webp" } });
  } catch {
    return unavailable(503);
  }
}
