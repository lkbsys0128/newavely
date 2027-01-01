import type { Locale } from "./i18n";
import { worshipSongTitle, type WorshipMusicPlan } from "./worship-music";
import { worshipMusicEn, worshipMusicKo } from "./worship-music-messages";
import { groupWorshipParts, splitWorshipFlow } from "./worship-song-flow";

const dateOptions = { timeZone: "UTC", year: "numeric", month: "long", day: "numeric" } as const;
const dates = {
  ko: new Intl.DateTimeFormat("ko-KR", dateOptions),
  en: new Intl.DateTimeFormat("en-US", { ...dateOptions, weekday: "short" }),
};

// Share only the rehearsal outline. Lyrics and document links stay in the app.
export function worshipMusicText({ day, songs, memo }: Pick<WorshipMusicPlan, "day" | "songs" | "memo">, locale: Locale) {
  const ko = locale === "ko";
  const labels = ko ? worshipMusicKo : worshipMusicEn;
  const blocks: string[] = [];
  for (const [i, song] of songs.entries()) {
    const title = song.title.trim();
    const key = song.key.trim();
    const flow = groupWorshipParts(splitWorshipFlow(song.flow))
      .map(({ label, count }) => count > 1 ? `${label} ×${count}` : label).join(" → ");
    if (!title && !key && !flow) continue;
    const name = worshipSongTitle(title);
    const heading = name !== title ? `[${labels.worshipMusicPostSermon}] ${name}` : title || labels.worshipMusicUntitled;
    const track = `${blocks.length + 1}. ${heading}${key ? ` (${key})` : ""}`;
    const segue = song.segue && songs[i + 1]?.title.trim() ? "\n↓ " + labels.worshipSegue : "";
    blocks.push((flow ? track + "\n" + flow : track) + segue);
  }
  const notes = memo.trim().replace(/\r\n?/g, "\n");
  if (notes) blocks.push(`[${labels.worshipMusicMemo}]\n${notes}`);
  if (!blocks.length) return "";
  const date = dates[locale].format(new Date(day + "T12:00:00Z"));
  return [`[${labels.worshipMusicTitle}] ${date}${ko ? " 주일" : ""}`, ...blocks].join("\n\n");
}
