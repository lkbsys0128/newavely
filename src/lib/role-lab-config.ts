import { z } from "zod";
import { roles } from "./rbac";

export const roleLabReturnUrl = "https://newavely.com/permissions";
export const roleLabCookie = "newavely-role-lab-controller";
export const roleLabLifetime = 60 * 60;
const productionProject = "pyunaujrwxyymjdqcjtx";
const identitySchema = z.object({
  id: z.string().regex(/^[a-z0-9-]{1,64}$/).refine(value => value !== "guest"),
  role: z.enum([...roles, "pending"]),
  authUserId: z.string().uuid(),
  email: z.string().regex(/^role-lab-[a-z0-9-]+@example\.invalid$/),
  groupId: z.string().uuid().nullable(),
  groupLabel: z.string().max(80),
}).strict();
export type RoleLabIdentity = z.infer<typeof identitySchema>;

const memberSchema = z.object({
  id: z.string().uuid(), auth_user_id: z.string().uuid(), role: z.enum(roles),
  status: z.enum(["active", "care", "new", "inactive"]), group_id: z.string().uuid().nullable(),
  custom_fields: z.object({ role_lab: z.boolean() }).strict(),
}).strict();
export function parseRoleLabMember(value: unknown) {
  const result = memberSchema.safeParse(value);
  return result.success ? result.data : null;
}

export function readRoleLabConfig(env: Record<string, string | undefined>) {
  if (env.ROLE_LAB_ENABLED !== "true") return null;
  const project = env.ROLE_LAB_PROJECT_REF ?? "";
  const secret = env.ROLE_LAB_SIGNING_SECRET ?? "";
  if (env.VERCEL_ENV === "production" || !/^[a-z]{20}$/.test(project) || project === productionProject ||
      env.NEXT_PUBLIC_SUPABASE_URL !== `https://${project}.supabase.co` || secret.length < 32) throw new Error("role_lab_not_configured");
  const identities = z.array(identitySchema).min(1).max(30).parse(JSON.parse(env.ROLE_LAB_IDENTITIES_JSON ?? "[]"));
  for (const key of ["id", "authUserId", "email"] as const) {
    if (new Set(identities.map(identity => identity[key])).size !== identities.length) throw new Error("role_lab_duplicate_identity");
  }
  return { project, secret, identities };
}

export function roleLabLaunchUrl(env: Record<string, string | undefined>) {
  if (env.ROLE_LAB_ENABLED === "true") return "/role-lab";
  try {
    const url = new URL(env.ROLE_LAB_URL ?? "");
    if (url.protocol !== "https:" || !url.hostname.endsWith(".vercel.app") || url.username || url.password || url.port || url.search || url.hash) return null;
    return `${url.origin}/role-lab`;
  } catch { return null; }
}

export function roleLabBlocksExternalEffects(env: Record<string, string | undefined>) {
  return env.ROLE_LAB_ENABLED === "true" && env.ROLE_LAB_ALLOW_EXTERNAL_EFFECTS !== "true";
}
