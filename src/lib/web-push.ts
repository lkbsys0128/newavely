import { z } from "zod";

// Browser-provided endpoints are untrusted network destinations. Never follow redirects.
const endpoint = /^https:\/\/(?:fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[A-Za-z0-9_:./%?=&+-]+$/;
export const subscription = z.object({
  endpoint: z.string().max(2048).regex(endpoint),
  keys: z.object({
    p256dh: z.string().regex(/^[A-Za-z0-9_-]{87}$/).refine(s => Buffer.from(s, "base64url")[0] === 4),
    auth: z.string().regex(/^[A-Za-z0-9_-]{22}$/),
  }),
});

export function pushConfig() {
  if (process.env.VERCEL_ENV !== "production" || process.env.ROLE_LAB_ENABLED === "true" ||
      !process.env.WEB_PUSH_VAPID || !process.env.CRON_SECRET || !process.env.SUPABASE_SERVICE_ROLE_KEY) return null;
  try {
    const { publicKey, privateKey } = JSON.parse(process.env.WEB_PUSH_VAPID);
    if (/^[\w-]{87}$/.test(publicKey) && /^[\w-]{43}$/.test(privateKey))
      return { publicKey: String(publicKey), privateKey: String(privateKey), subject: "https://newavely.com" };
  } catch { /* Disable delivery if key configuration is incomplete. */ }
  return null;
}
