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

export const newaveAvatars = [
  { preset: "newave-vocal", category: "worship", src: "/avatars/newave/01-vocal.webp",
    label: { ko: "찬양하는 보컬", en: "Vocalist" } },
  { preset: "newave-guitar", category: "worship", src: "/avatars/newave/02-guitar.webp",
    label: { ko: "기타 연주자", en: "Guitarist" } },
  { preset: "newave-keys", category: "worship", src: "/avatars/newave/03-keys.webp",
    label: { ko: "건반 연주자", en: "Keyboardist" } },
  { preset: "newave-drums", category: "worship", src: "/avatars/newave/04-drums.webp",
    label: { ko: "드럼 연주자", en: "Drummer" } },
  { preset: "newave-violin", category: "worship", src: "/avatars/newave/05-violin.webp",
    label: { ko: "바이올린 연주자", en: "Violinist" } },
  { preset: "newave-prayer", category: "worship", src: "/avatars/newave/06-prayer.webp",
    label: { ko: "두 손 모아 기도", en: "Hands in prayer" } },
  { preset: "newave-scripture", category: "worship", src: "/avatars/newave/07-scripture.webp",
    label: { ko: "말씀 읽기", en: "Bible reading" } },
  { preset: "newave-message", category: "worship", src: "/avatars/newave/08-message.webp",
    label: { ko: "말씀 전하기", en: "Sharing the Word" } },
  { preset: "newave-worship", category: "worship", src: "/avatars/newave/09-worship.webp",
    label: { ko: "두 손 들고 예배", en: "Hands raised in worship" } },
  { preset: "newave-sound", category: "worship", src: "/avatars/newave/10-sound.webp",
    label: { ko: "음향 엔지니어", en: "Sound engineer" } },
  { preset: "newave-welcome", category: "community", src: "/avatars/newave/11-welcome.webp",
    label: { ko: "반가운 인사", en: "Warm welcome" } },
  { preset: "newave-camera", category: "community", src: "/avatars/newave/12-camera.webp",
    label: { ko: "사진으로 담기", en: "Photographer" } },
  { preset: "newave-journal", category: "community", src: "/avatars/newave/13-journal.webp",
    label: { ko: "묵상 노트", en: "Reflection journal" } },
  { preset: "newave-coffee", category: "community", src: "/avatars/newave/14-coffee.webp",
    label: { ko: "커피 한 잔", en: "Coffee and conversation" } },
  { preset: "newave-bread", category: "community", src: "/avatars/newave/15-bread.webp",
    label: { ko: "빵 나눔", en: "Sharing bread" } },
  { preset: "newave-seedling", category: "community", src: "/avatars/newave/16-seedling.webp",
    label: { ko: "새싹 돌보기", en: "Nurturing growth" } },
  { preset: "newave-heart", category: "community", src: "/avatars/newave/17-heart.webp",
    label: { ko: "사랑 나눔", en: "Sharing love" } },
  { preset: "newave-cross", category: "community", src: "/avatars/newave/18-cross.webp",
    label: { ko: "십자가를 품고", en: "Holding the cross" } },
  { preset: "newave-flowers", category: "community", src: "/avatars/newave/19-flowers.webp",
    label: { ko: "축복의 꽃다발", en: "Bouquet of blessings" } },
  { preset: "newave-lantern", category: "community", src: "/avatars/newave/20-lantern.webp",
    label: { ko: "길을 밝히는 등불", en: "Guiding light" } },
] as const;

export const creationAvatars = [
  { preset: "creation-corgi", category: "animal", src: "/avatars/creation/corgi.webp",
    label: { ko: "웰시코기", en: "Corgi" } },
  { preset: "creation-cat", category: "animal", src: "/avatars/creation/cat.webp",
    label: { ko: "고양이", en: "Cat" } },
  { preset: "creation-rabbit", category: "animal", src: "/avatars/creation/rabbit.webp",
    label: { ko: "토끼", en: "Rabbit" } },
  { preset: "creation-fox", category: "animal", src: "/avatars/creation/fox.webp",
    label: { ko: "여우", en: "Fox" } },
  { preset: "creation-bear", category: "animal", src: "/avatars/creation/bear.webp",
    label: { ko: "곰", en: "Bear" } },
  { preset: "creation-penguin", category: "animal", src: "/avatars/creation/penguin.webp",
    label: { ko: "펭귄", en: "Penguin" } },
  { preset: "creation-otter", category: "animal", src: "/avatars/creation/otter.webp",
    label: { ko: "수달", en: "Otter" } },
  { preset: "creation-owl", category: "animal", src: "/avatars/creation/owl.webp",
    label: { ko: "부엉이", en: "Owl" } },
  { preset: "creation-deer", category: "animal", src: "/avatars/creation/deer.webp",
    label: { ko: "사슴", en: "Deer" } },
  { preset: "creation-turtle", category: "animal", src: "/avatars/creation/turtle.webp",
    label: { ko: "거북이", en: "Turtle" } },
  { preset: "creation-sunflower", category: "nature", src: "/avatars/creation/sunflower.webp",
    label: { ko: "해바라기", en: "Sunflower" } },
  { preset: "creation-maple", category: "nature", src: "/avatars/creation/maple.webp",
    label: { ko: "단풍잎", en: "Maple leaf" } },
  { preset: "creation-cactus", category: "nature", src: "/avatars/creation/cactus.webp",
    label: { ko: "선인장", en: "Cactus" } },
  { preset: "creation-mushroom", category: "nature", src: "/avatars/creation/mushroom.webp",
    label: { ko: "버섯", en: "Mushroom" } },
  { preset: "creation-mountain", category: "nature", src: "/avatars/creation/mountain.webp",
    label: { ko: "산봉우리", en: "Mountain" } },
  { preset: "creation-wave", category: "nature", src: "/avatars/creation/wave.webp",
    label: { ko: "파도", en: "Ocean wave" } },
  { preset: "creation-moon", category: "nature", src: "/avatars/creation/moon.webp",
    label: { ko: "초승달", en: "Crescent moon" } },
  { preset: "creation-cloud", category: "nature", src: "/avatars/creation/cloud.webp",
    label: { ko: "구름", en: "Cloud" } },
  { preset: "creation-snowflake", category: "nature", src: "/avatars/creation/snowflake.webp",
    label: { ko: "눈송이", en: "Snowflake" } },
  { preset: "creation-blossom", category: "nature", src: "/avatars/creation/blossom.webp",
    label: { ko: "벚꽃", en: "Cherry blossom" } },
] as const;

export const everydayAvatars = [
  { preset: "everyday-paint", category: "hobby", src: "/avatars/everyday/paint.webp",
    label: { ko: "그림 그리기", en: "Painting" } },
  { preset: "everyday-headphones", category: "hobby", src: "/avatars/everyday/headphones.webp",
    label: { ko: "음악 감상", en: "Headphones" } },
  { preset: "everyday-soccer", category: "hobby", src: "/avatars/everyday/soccer.webp",
    label: { ko: "축구", en: "Soccer" } },
  { preset: "everyday-basketball", category: "hobby", src: "/avatars/everyday/basketball.webp",
    label: { ko: "농구", en: "Basketball" } },
  { preset: "everyday-bicycle", category: "hobby", src: "/avatars/everyday/bicycle.webp",
    label: { ko: "자전거", en: "Bicycle" } },
  { preset: "everyday-backpack", category: "hobby", src: "/avatars/everyday/backpack.webp",
    label: { ko: "하이킹", en: "Hiking" } },
  { preset: "everyday-telescope", category: "hobby", src: "/avatars/everyday/telescope.webp",
    label: { ko: "별 관측", en: "Stargazing" } },
  { preset: "everyday-film", category: "hobby", src: "/avatars/everyday/film.webp",
    label: { ko: "영화 감상", en: "Film" } },
  { preset: "everyday-chess", category: "hobby", src: "/avatars/everyday/chess.webp",
    label: { ko: "체스", en: "Chess" } },
  { preset: "everyday-origami", category: "hobby", src: "/avatars/everyday/origami.webp",
    label: { ko: "종이접기", en: "Origami" } },
  { preset: "everyday-teapot", category: "daily", src: "/avatars/everyday/teapot.webp",
    label: { ko: "차 한 잔", en: "Teapot" } },
  { preset: "everyday-strawberry", category: "daily", src: "/avatars/everyday/strawberry.webp",
    label: { ko: "딸기", en: "Strawberry" } },
  { preset: "everyday-bento", category: "daily", src: "/avatars/everyday/bento.webp",
    label: { ko: "도시락", en: "Lunch box" } },
  { preset: "everyday-donut", category: "daily", src: "/avatars/everyday/donut.webp",
    label: { ko: "도넛", en: "Doughnut" } },
  { preset: "everyday-icecream", category: "daily", src: "/avatars/everyday/icecream.webp",
    label: { ko: "아이스크림", en: "Ice cream" } },
  { preset: "everyday-clock", category: "daily", src: "/avatars/everyday/clock.webp",
    label: { ko: "알람 시계", en: "Alarm clock" } },
  { preset: "everyday-umbrella", category: "daily", src: "/avatars/everyday/umbrella.webp",
    label: { ko: "우산", en: "Umbrella" } },
  { preset: "everyday-puzzle", category: "daily", src: "/avatars/everyday/puzzle.webp",
    label: { ko: "퍼즐", en: "Puzzle" } },
  { preset: "everyday-letter", category: "daily", src: "/avatars/everyday/letter.webp",
    label: { ko: "편지", en: "Letter" } },
  { preset: "everyday-popcorn", category: "daily", src: "/avatars/everyday/popcorn.webp",
    label: { ko: "팝콘", en: "Popcorn" } },
] as const;

export const illustratedAvatars = [...bibleAvatars, ...newaveAvatars, ...creationAvatars, ...everydayAvatars] as const;
export const avatarPresets = [...legacyAvatarPresets, ...illustratedAvatars.map(avatar => avatar.preset)] as const;
export type AvatarPreset = typeof avatarPresets[number];

export function getAvatarIllustration(preset: AvatarPreset) {
  return illustratedAvatars.find(avatar => avatar.preset === preset);
}

export const avatarFrames = ["thin", "bold", "double"] as const;
export type AvatarFrame = typeof avatarFrames[number];
export function isAvatarFrame(value: unknown): value is AvatarFrame {
  return avatarFrames.includes(value as AvatarFrame);
}

export type MemberAvatar = { kind: "preset"; preset: AvatarPreset | `${AvatarPreset}:${AvatarFrame}` };

export function createMemberAvatar(preset: AvatarPreset, frame?: AvatarFrame): MemberAvatar {
  return { kind: "preset", preset: frame ? `${preset}:${frame}` : preset };
}

export function getAvatarAppearance(value: unknown): { preset: AvatarPreset; frame?: AvatarFrame } {
  if (value && typeof value === "object") {
    const avatar = value as Record<string, unknown>;
    if (avatar.kind === "preset" && typeof avatar.preset === "string") {
      const [preset, frame, extra] = avatar.preset.split(":");
      if (avatarPresets.includes(preset as AvatarPreset) && extra === undefined &&
          (frame === undefined || isAvatarFrame(frame))) {
        return { preset: preset as AvatarPreset, frame };
      }
    }
  }
  return { preset: "default" };
}

export function parseMemberAvatar(value: unknown): MemberAvatar {
  const { preset, frame } = getAvatarAppearance(value);
  return createMemberAvatar(preset, frame);
}
