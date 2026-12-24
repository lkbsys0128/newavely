"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { avatarPresets, createMemberAvatar, isAvatarFrame, isAvatarTone, type MemberAvatar, type AvatarPreset } from "@/lib/member-avatar";
import type { MessageKey } from "@/lib/i18n";

export type AvatarResult = { ok: boolean; message: MessageKey; avatar?: MemberAvatar };

export async function saveMyAvatar(form: FormData): Promise<AvatarResult> {
  try {
    const preset = String(form.get("preset")) as AvatarPreset;
    const frame = form.get("frame");
    const tone = form.get("tone");
    if (!avatarPresets.includes(preset) || (frame !== null && !isAvatarFrame(frame)) ||
        (tone !== null && !isAvatarTone(tone)) || form.has("photo")) {
      return { ok: false, message: "profileAvatarInvalid" };
    }
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) return { ok: false, message: "profileAvatarFailed" };
    const { data: member, error } = await supabase.from("members").select("id,status").eq("auth_user_id", user.id).single();
    if (error || !member || !["active", "care"].includes(member.status)) return { ok: false, message: "profileAvatarFailed" };
    const expected = JSON.parse(String(form.get("expected") ?? "null"));
    const avatar = createMemberAvatar({ preset, frame: frame ?? undefined, tone: tone ?? undefined });
    const { error: saveError } = await supabase.rpc("save_my_member_avatar", { p_avatar: avatar, p_expected: expected });
    if (saveError) return { ok: false, message: saveError.code === "40001" ? "profileAvatarConflict" : "profileAvatarFailed" };
    for (const path of ["/", "/members", "/groups", "/audit", "/profile", `/members/${member.id}`, "/prayer", "/community"]) revalidatePath(path);
    return { ok: true, message: "profileAvatarSaved", avatar };
  } catch {
    return { ok: false, message: "profileAvatarFailed" };
  }
}
