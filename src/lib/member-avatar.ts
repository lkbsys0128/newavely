export const legacyAvatarPresets = ["default", "cross", "church", "bible", "fish", "wheat", "grapes", "heart", "prayer", "flame", "sunrise", "rainbow", "anchor", "crown", "star", "gift", "praise", "shield", "footsteps", "lamp", "sprout"] as const;
export type LegacyAvatarPreset = typeof legacyAvatarPresets[number];

export const bibleAvatars = [
  { preset: "bible-noah", category: "person", src: "/avatars/bible/01-noah.webp",
    label: { ko: "노아", en: "Noah" }, scripture: { ko: "창세기 6–9장", en: "Genesis 6–9" } },
  { preset: "bible-moses", category: "person", src: "/avatars/bible/02-moses.webp",
    label: { ko: "모세", en: "Moses" }, scripture: { ko: "출애굽기 31:18", en: "Exodus 31:18" } },
  { preset: "bible-david", category: "person", src: "/avatars/bible/03-david.webp",
    label: { ko: "다윗", en: "David" }, scripture: { ko: "사무엘상 16:23", en: "1 Samuel 16:23" } },
  { preset: "bible-daniel", category: "person", src: "/avatars/bible/04-daniel.webp",
    label: { ko: "다니엘", en: "Daniel" }, scripture: { ko: "다니엘 6장", en: "Daniel 6" } },
  { preset: "bible-esther", category: "person", src: "/avatars/bible/05-esther.webp",
    label: { ko: "에스더", en: "Esther" }, scripture: { ko: "에스더 4:14", en: "Esther 4:14" } },
  { preset: "bible-ruth", category: "person", src: "/avatars/bible/06-ruth.webp",
    label: { ko: "룻", en: "Ruth" }, scripture: { ko: "룻기 2장", en: "Ruth 2" } },
  { preset: "bible-jonah", category: "person", src: "/avatars/bible/07-jonah.webp",
    label: { ko: "요나", en: "Jonah" }, scripture: { ko: "요나 1:17", en: "Jonah 1:17" } },
  { preset: "bible-peter", category: "person", src: "/avatars/bible/08-peter.webp",
    label: { ko: "베드로", en: "Peter" }, scripture: { ko: "마태복음 4:18–20", en: "Matthew 4:18–20" } },
  { preset: "bible-mary", category: "person", src: "/avatars/bible/09-mary.webp",
    label: { ko: "마리아", en: "Mary" }, scripture: { ko: "누가복음 1:38", en: "Luke 1:38" } },
  { preset: "bible-joseph", category: "person", src: "/avatars/bible/10-joseph.webp",
    label: { ko: "요셉", en: "Joseph" }, scripture: { ko: "창세기 37:3", en: "Genesis 37:3" } },
  { preset: "bible-lamb", category: "symbol", src: "/avatars/bible/11-lamb.webp",
    label: { ko: "어린양", en: "Lamb" }, scripture: { ko: "요한복음 1:29", en: "John 1:29" } },
  { preset: "bible-dove", category: "symbol", src: "/avatars/bible/12-dove.webp",
    label: { ko: "비둘기", en: "Dove" }, scripture: { ko: "창세기 8:11", en: "Genesis 8:11" } },
  { preset: "bible-lion", category: "symbol", src: "/avatars/bible/13-lion.webp",
    label: { ko: "사자", en: "Lion" }, scripture: { ko: "요한계시록 5:5", en: "Revelation 5:5" } },
  { preset: "bible-fish", category: "symbol", src: "/avatars/bible/14-fish.webp",
    label: { ko: "물고기", en: "Fish" }, scripture: { ko: "마태복음 4:19", en: "Matthew 4:19" } },
  { preset: "bible-ark", category: "symbol", src: "/avatars/bible/15-ark.webp",
    label: { ko: "노아의 방주", en: "Noah’s Ark" }, scripture: { ko: "창세기 6:14", en: "Genesis 6:14" } },
  { preset: "bible-bible", category: "symbol", src: "/avatars/bible/16-bible.webp",
    label: { ko: "성경", en: "Bible" }, scripture: { ko: "디모데후서 3:16", en: "2 Timothy 3:16" } },
  { preset: "bible-lamp", category: "symbol", src: "/avatars/bible/17-lamp.webp",
    label: { ko: "등불", en: "Lamp" }, scripture: { ko: "시편 119:105", en: "Psalm 119:105" } },
  { preset: "bible-crown", category: "symbol", src: "/avatars/bible/18-crown.webp",
    label: { ko: "면류관", en: "Crown" }, scripture: { ko: "야고보서 1:12", en: "James 1:12" } },
  { preset: "bible-cross", category: "symbol", src: "/avatars/bible/19-cross.webp",
    label: { ko: "십자가", en: "Cross" }, scripture: { ko: "갈라디아서 6:14", en: "Galatians 6:14" } },
  { preset: "bible-anchor", category: "symbol", src: "/avatars/bible/20-anchor.webp",
    label: { ko: "닻", en: "Anchor" }, scripture: { ko: "히브리서 6:19", en: "Hebrews 6:19" } },
] as const;

export const avatarPresets = [...legacyAvatarPresets, ...bibleAvatars.map(avatar => avatar.preset)] as const;
export type AvatarPreset = typeof avatarPresets[number];

export function getBibleAvatar(preset: AvatarPreset) {
  return bibleAvatars.find(avatar => avatar.preset === preset);
}

export type MemberAvatar = { kind: "preset"; preset: AvatarPreset };
export function parseMemberAvatar(value: unknown): MemberAvatar {
  if (value && typeof value === "object") {
    const avatar = value as Record<string, unknown>;
    if (avatar.kind === "preset" && avatarPresets.includes(avatar.preset as AvatarPreset)) return { kind: "preset", preset: avatar.preset as AvatarPreset };
  }
  return { kind: "preset", preset: "default" };
}
