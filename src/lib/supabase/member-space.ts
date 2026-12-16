import "server-only";
import { getRequestAuth } from "./request-auth";
import { getRenderMemberRow } from "./current-member-row";
import { hasSupabaseEnv } from "./env";
import { isRegisteredMember } from "../registration-access";
import type { Viewer } from "../member-space";
import { releaseFeatures } from "../release-features.mjs";

export const spaceEnabled = releaseFeatures(process.env).memberExperience;

export async function readViewer({
  user,
  supabase,
}: Awaited<ReturnType<typeof getRequestAuth>>): Promise<Viewer> {
  if (!user) return "guest";
  const { data } = await getRenderMemberRow(supabase, user.id);
  return data && isRegisteredMember(data) ? { account: user.id, member: data.id } : "pending";
}

export async function spaceViewer(): Promise<Viewer> {
  if (!spaceEnabled || !hasSupabaseEnv()) return "guest";
  return readViewer(await getRequestAuth());
}
