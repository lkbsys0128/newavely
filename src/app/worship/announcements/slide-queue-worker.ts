import "server-only";

const previewRef = "xghrctxjtjnnhnpqvzav";
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
export type QueueLane = "preview" | "production";
export type QueueStatus = "wait" | "stored" | "failed" | "stop";

// Called only on the server, never at workflow serialization time. The
// project, lane, transport and credential format are pinned independently.
export function queueWorkerConfig(lane: QueueLane) {
  if ((lane !== "preview" && lane !== "production") || process.env.VERCEL_ENV !== lane ||
      process.env.ROLE_LAB_ENABLED === "true" || process.env.NW_SLIDES_MODE !== lane + "-v2-queue") return null;
  const ref = lane === "preview" ? previewRef : process.env.NW_SLIDES_PRODUCTION_REF;
  if (!ref || !/^[a-z]{20}$/.test(ref) || (lane === "production" && ref === previewRef)) return null;
  const origin = "https://" + ref + ".supabase.co";
  if (origin !== process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  const jwt = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const secret = process.env.NW_SLIDES_QUEUE_WORKER_SECRET;
  if (!jwt || jwt.length > 4096 || !/^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]{43}$/.test(jwt) ||
      !secret || !/^[a-f0-9]{64}$/.test(secret)) return null;
  try {
    const [h,p] = jwt.split(".");
    const header = JSON.parse(Buffer.from(h,"base64url").toString("utf8"));
    const body = JSON.parse(Buffer.from(p,"base64url").toString("utf8"));
    if (header.alg !== "HS256" || body.iss !== "supabase" || body.role !== "anon" || body.ref !== ref ||
        typeof body.exp !== "number" || !Number.isFinite(body.exp) || body.exp <= Date.now()/1000) return null;
  } catch { return null; }
  return {origin,jwt,secret};
}

export async function wakeSlideQueue(lane: QueueLane,id: string): Promise<QueueStatus> {
  const config = queueWorkerConfig(lane);
  if (!config || !uuid.test(id)) return "stop";
  try {
    const result=await fetch(config.origin + "/functions/v1/nw-ads-v2/queue-step", {
      method:"POST", redirect:"error", cache:"no-store", signal:AbortSignal.timeout(15000),
      headers:{authorization:"Bearer "+config.jwt,apikey:config.jwt,
        "x-nw-slides-worker":config.secret,"content-type":"application/json"},
      body:JSON.stringify({lane,id}),
    });
    if ([401,403,404].includes(result.status)) return "stop";
    if (!result.ok) return "wait";
    const body=await result.json();
    // No packet, key, image, URL, or response body goes into workflow history.
    if (!body || Object.keys(body).length!==1 || !["wait","stored","failed","stop"].includes(body.status)) return "stop";
    return body.status as QueueStatus;
  } catch { return "wait"; } // Only a later state check, no mail resend or packet redelivery.
}
