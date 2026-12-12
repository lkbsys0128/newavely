export const avatarPresets = ["default", "smile", "sprout", "sun", "flower", "star"] as const;
export type AvatarPreset = typeof avatarPresets[number];
export type MemberAvatar = { kind: "preset"; preset: AvatarPreset } | { kind: "photo"; path: string };
export const avatarPathPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;
export function parseMemberAvatar(value: unknown): MemberAvatar {
  if (value && typeof value === "object") {
    const avatar = value as Record<string, unknown>;
    if (avatar.kind === "photo" && typeof avatar.path === "string" && avatarPathPattern.test(avatar.path)) return { kind: "photo", path: avatar.path };
    if (avatar.kind === "preset" && avatarPresets.includes(avatar.preset as AvatarPreset)) return { kind: "preset", preset: avatar.preset as AvatarPreset };
  }
  return { kind: "preset", preset: "default" };
}
