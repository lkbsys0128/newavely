import { timingSafeEqual } from "node:crypto";
import { sendNotification, type PushSubscription } from "web-push";
import { createServiceRoleClient } from "@/lib/supabase/service-role";
import { pushConfig, subscription } from "@/lib/web-push";

export const dynamic = "force-dynamic";
export const maxDuration = 90;

type Job = PushSubscription & { claim: string; kind: string; locale: string; tag: string };
async function deliver(job: Job, vapidDetails: NonNullable<ReturnType<typeof pushConfig>>) {
  const target = subscription.safeParse(job);
  if (!target.success) return "expired";
  try {
    const { kind, locale, tag } = job;
    await sendNotification(target.data, JSON.stringify({ kind, locale, tag }), {
      vapidDetails, timeout: 5000, TTL: kind === "group" ? 300 : 1800,
    });
    return "accepted";
  } catch (error) {
    const status = (error as { statusCode?: number })?.statusCode;
    if (status === 404 || status === 410) return "expired";
    if (status === 400 || status === 413) return "invalid";
    return "retry";
  }
}

export async function GET(request: Request) {
  const auth = Buffer.from(request.headers.get("authorization") ?? "");
  const expected = Buffer.from("Bearer " + process.env.CRON_SECRET);
  if (!process.env.CRON_SECRET || auth.length !== expected.length || !timingSafeEqual(auth, expected))
    return new Response(null, { status: 401 });
  const config = pushConfig();
  if (!config) return Response.json({ enabled: false });
  try {
    const db = createServiceRoleClient();
    const { data, error } = await db.rpc("web_push_claim");
    if (error || !Array.isArray(data)) throw new Error();
    let accepted = 0;
    let failed = 0;
    for (let i = 0; i < data.length; i += 10) {
      const results = await Promise.all(data.slice(i, i + 10).map(async (job: Job) => ({
        claim: job.claim, result: await deliver(job, config),
      })));
      const saved = await db.rpc("web_push_finish", { p_results: results });
      if (saved.error) throw new Error();
      accepted += results.filter(r => r.result === "accepted").length;
      failed += results.filter(r => r.result === "retry" || r.result === "invalid").length;
    }
    return Response.json({ checked: data.length, accepted, failed }, { status: failed ? 502 : 200 });
  } catch { return Response.json({ error: "Delivery unavailable" }, { status: 503 }); }
}
