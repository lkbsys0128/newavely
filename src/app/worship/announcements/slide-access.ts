import "server-only";
import { cache } from "react";
import { getRenderNavigation } from "@/lib/supabase/render-navigation";
import { myWorshipAccess } from "@/lib/supabase/worship-team-access";
import { getRequestAuth } from "@/lib/supabase/request-auth";
import { readRoleLabConfig } from "@/lib/role-lab-config";

export const canUseLabSlideSample = cache(async () => {
  if (process.env.VERCEL_ENV !== "preview" || !readRoleLabConfig(process.env)) return false;
  const { user, error } = await getRequestAuth();
  if (error || user?.app_metadata?.newavely_role_lab !== true) return false;
  return (await myWorshipAccess())?.teams.includes("service") === true;
});

export const canUseSlidePreview = cache(async () => {
  if (process.env.ROLE_LAB_ENABLED === "true") return false;
  const { user, error } = await getRequestAuth();
  if (error || !user || user.app_metadata?.role_lab || user.email?.startsWith("role-lab-")) return false;
  const { role } = await getRenderNavigation();
  if (!role) return false;
  return role === "owner" || role === "admin" ||
    (await myWorshipAccess())?.teams.includes("service") === true;
});
