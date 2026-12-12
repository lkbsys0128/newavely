export const avatarPresets = ["default", "cross", "church", "bible", "fish", "wheat", "grapes", "heart", "prayer", "flame", "sunrise", "rainbow", "anchor", "crown", "star", "gift", "praise", "shield", "footsteps", "lamp", "sprout"] as const;
export type AvatarPreset = typeof avatarPresets[number];
export type MemberAvatar = { kind: "preset"; preset: AvatarPreset };
export function parseMemberAvatar(value: unknown): MemberAvatar {
  if (value && typeof value === "object") {
    const avatar = value as Record<string, unknown>;
    if (avatar.kind === "preset" && avatarPresets.includes(avatar.preset as AvatarPreset)) return { kind: "preset", preset: avatar.preset as AvatarPreset };
  }
  return { kind: "preset", preset: "default" };
}
