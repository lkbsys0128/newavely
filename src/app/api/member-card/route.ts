import { z } from "zod";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { normalizeMinistryList } from "@/lib/member-field-options";
import { parseMemberAvatar } from "@/lib/member-avatar";

const lookup = z.union([
  z.strictObject({ id: z.uuid() }),
  z.strictObject({ name: z.string().trim().min(1).max(100) }),
]);

function reply(value: unknown, status: number) {
  return Response.json(value, { status, headers: { "Cache-Control": "private, no-store", Vary: "Cookie" } });
}

export async function POST(request: Request) {
  if (request.headers.get("content-type") !== "application/json" ||
      request.headers.get("x-newavely") !== "member" ||
      (request.headers.has("sec-fetch-site") && request.headers.get("sec-fetch-site") !== "same-origin") ||
      Number(request.headers.get("content-length")) > 1024) return reply(null, 403);
  const input = lookup.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(null, 400);
  try {
    const { user, supabase, error } = await getRequestAuth();
    if (!user || error) return reply(null, 403);
    // The session RPC also enforces current membership and the target's visibility.
    const { data, error: failure } = await supabase.rpc("member_profile_card",
      "id" in input.data ? { p_id: input.data.id } : { p_name: input.data.name });
    if (failure) return reply(null, failure.code === "42501" ? 403 : 503);
    if (!data) return reply(null, 404);
    return reply({
      name: data.name, avatar: parseMemberAvatar(data.avatar), group: data.group,
      ministries: normalizeMinistryList(data.ministries), message: data.message,
    }, 200);
  } catch {
    return reply(null, 503);
  }
}
