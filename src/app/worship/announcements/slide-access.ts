import "server-only";
import { cache } from "react";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { myWorshipAccess } from "@/lib/supabase/worship-team-access";
import { getRequestAuth } from "@/lib/supabase/request-auth";

const pvRef = "xghrctxjtjnnhnpqvzav";
export function slideTarget() {
  const lane = process.env.VERCEL_ENV;
  const mode = process.env.NW_SLIDES_MODE;
  if (process.env.ROLE_LAB_ENABLED === "true") return null;
  const archive = lane === "preview" && mode === undefined;
  const queue = (lane === "production" || lane === "preview") && mode === lane + "-v2-queue";
  if (!archive && !queue && !((lane === "production" || lane === "preview") && mode === lane + "-v2")) return null;
  const ref = lane === "preview" ? pvRef : process.env.NW_SLIDES_PRODUCTION_REF;
  if (!ref || !/^[a-z]{20}$/.test(ref) || (lane === "production" && ref === pvRef)) return null;
  const origin = "https://" + ref + ".supabase.co";
  if (origin !== process.env.NEXT_PUBLIC_SUPABASE_URL) return null;
  return {lane, origin, transport: queue ? "queue" : "http", fn: archive ? "nw-ads-v1-archive-read" : "nw-ads-v2"};
}
export const canUseSlidePreview = cache(async () => {
  if (!slideTarget()) return false;
  const { user, error } = await getRequestAuth();
  if (error || !user || user.app_metadata?.role_lab || user.email?.startsWith("role-lab-")) return false;
  const { role } = await getRenderNavigation();
  if (!role) return false;
  return role === "owner" || role === "admin" ||
    (await myWorshipAccess())?.teams.includes("service") === true;
});
