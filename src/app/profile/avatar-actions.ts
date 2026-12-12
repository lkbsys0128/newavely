"use server";

import sharp from "sharp";
import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { avatarPresets, parseMemberAvatar, type MemberAvatar, type AvatarPreset } from "@/lib/member-avatar";
import type { MessageKey } from "@/lib/i18n";

export type AvatarResult = { ok: boolean; message: MessageKey; avatar?: MemberAvatar };

export async function saveMyAvatar(form: FormData): Promise<AvatarResult> {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: false, message: "profileAvatarFailed" };
  const { data: member, error } = await supabase.from("members").select("id,status,custom_fields").eq("auth_user_id", user.id).single();
  if (error || !member || !["active", "care"].includes(member.status)) return { ok: false, message: "profileAvatarFailed" };
  let uploaded: string | null = null;
  let saved = false;
  try {
    const expected = JSON.parse(String(form.get("expected") ?? "null"));
    let avatar: MemberAvatar;
    const photo = form.get("photo");
    if (photo instanceof File && photo.size > 0) {
      if (photo.size > 1024 * 1024 || !["image/jpeg", "image/png"].includes(photo.type)) return { ok: false, message: "profileAvatarInvalid" };
      const image = sharp(Buffer.from(await photo.arrayBuffer()), { limitInputPixels: 16_000_000, failOn: "error" });
      const metadata = await image.metadata();
      if (!["jpeg", "png"].includes(metadata.format ?? "") || (metadata.pages ?? 1) > 1) return { ok: false, message: "profileAvatarInvalid" };
      // Re-encode on the server: strip metadata and reject non-raster/polyglot payloads.
      const bytes = await image.rotate().resize(512, 512, { fit: "cover" }).jpeg({ quality: 82 }).toBuffer();
      const path = `${member.id}/${randomUUID()}.jpg`;
      const { error: uploadError } = await supabase.storage.from("member-avatars").upload(path, bytes, { contentType: "image/jpeg", upsert: false, cacheControl: "0" });
      if (uploadError) throw uploadError;
      uploaded = path;
      avatar = { kind: "photo", path };
    } else {
      const preset = String(form.get("preset")) as AvatarPreset;
      if (!avatarPresets.includes(preset)) return { ok: false, message: "profileAvatarInvalid" };
      avatar = { kind: "preset", preset };
    }
    const { error: saveError } = await supabase.rpc("save_my_member_avatar", { p_avatar: avatar, p_expected: expected });
    if (saveError) {
      if (saveError.code === "40001") return { ok: false, message: "profileAvatarConflict" };
      throw saveError;
    }
    saved = true;
    const old = parseMemberAvatar(member.custom_fields?.profile_avatar);
    if (old.kind === "photo" && old.path.startsWith(`${member.id}/`) && old.path !== uploaded) {
      await supabase.storage.from("member-avatars").remove([old.path]);
    }
    for (const path of ["/", "/members", "/groups", "/audit"]) revalidatePath(path);
    revalidatePath("/profile");
    revalidatePath(`/members/${member.id}`);
    return { ok: true, message: "profileAvatarSaved", avatar };
  } catch {
    return { ok: false, message: "profileAvatarFailed" };
  } finally {
    if (uploaded && !saved) await supabase.storage.from("member-avatars").remove([uploaded]);
  }
}
