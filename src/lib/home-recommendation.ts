import { validAnnouncementDate } from "./bulletin-announcement-priority";

// Availability only. The home page never needs the note, the answers, or the song links.
export type RecommendationSource = {
  date: string;
  sharing: boolean;
  songs: boolean;
  apply: boolean;
  reflect: boolean;
};

export type Recommendation = {
  kind: "worship" | "word" | "songs" | "prayer" | "apply" | "reflect";
  href: string;
};

export function homeRecommendation(
  today: string, source: RecommendationSource | null, showCommunity: boolean,
): Recommendation | null {
  if (!validAnnouncementDate(today)) return null;
  // Use calendar days from the same Seattle clock as the heading, including across DST.
  const sunday = new Date(`${today}T12:00:00Z`);
  const weekday = sunday.getUTCDay();
  if (weekday === 0) return showCommunity ? { kind: "worship", href: "/community?kind=worship" } : null;
  if (weekday === 3) return { kind: "prayer", href: "/prayer" };

  sunday.setUTCDate(sunday.getUTCDate() - weekday);
  if (!source || source.date !== sunday.toISOString().slice(0, 10)) return null;
  if (weekday === 1 && source.sharing) return { kind: "word", href: "/bulletin#sharing" };
  if ((weekday === 2 || weekday === 6) && source.songs) return { kind: "songs", href: "/bulletin#songs" };
  // The public question is available even where the private notebook is disabled.
  if (weekday === 4 && source.apply) return { kind: "apply", href: "/bulletin#apply" };
  if (weekday === 5 && source.reflect) return { kind: "reflect", href: "/bulletin#sharing" };
  return null;
}
