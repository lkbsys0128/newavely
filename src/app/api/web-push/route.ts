import { z } from "zod";
import { createClient } from "@/lib/supabase/server";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { pushConfig, subscription } from "@/lib/web-push";

const input = z.object({
  action: z.enum(["status", "enable", "disable", "settings"]),
  locale: z.enum(["ko", "en"]),
  subscription: subscription.nullable(),
  groups: z.boolean().default(true),
  music: z.boolean().default(true),
});

function reply(data: object, status = 200) {
  return Response.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: Request) {
  const config = pushConfig();
  if (!config) return reply({ available: false }, 503);
  if (request.headers.get("origin") !== new URL(request.url).origin ||
      request.headers.get("x-newavely") !== "push" ||
      request.headers.get("content-type") !== "application/json") return reply({}, 403);
  if (Number(request.headers.get("content-length") ?? Infinity) > 4096) return reply({}, 413);
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return reply({}, 400);
  const { action, locale, subscription: sub, groups, music } = parsed.data;
  if (!sub && action !== "status") return reply({}, 400);
  try {
    const supabase = await createClient();
    const { data, error } = await supabase.auth.getClaims();
    const claims = data?.claims;
    if (error || !claims?.sub || !claims.session_id) return reply({}, 401);
    const result = await createServiceRoleClient().rpc("web_push_device", {
      p_account: claims.sub, p_session: claims.session_id, p_action: action,
      p_endpoint: sub?.endpoint ?? null, p_keys: sub?.keys ?? null, p_locale: locale,
      p_groups: groups, p_music: music,
    });
    if (result.error || !result.data) return reply({}, 403);
    // Query only the current authenticated member's confirmed assignments, and
    // only while device push is enabled. Delivery already enforces this same
    // music assignment in web_push_claim; never infer it from role or labels.
    let musicAvailable = false;
    if (result.data.enabled === true) {
      try {
        const assignment = await supabase.rpc("worship_team_assignments").abortSignal(AbortSignal.timeout(3000));
        musicAvailable = !assignment.error && Array.isArray(assignment.data) && assignment.data.includes("music");
      } catch { /* Keep common device settings usable and hide the team-only switch. */ }
    }
    return reply({ ...result.data, musicAvailable, publicKey: config.publicKey });
  } catch { return reply({}, 503); }
}
