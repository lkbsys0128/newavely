import { z } from "zod";
import { isTemporaryScoreLink, temporaryScoreMessage } from "./prayer-image-link";
import type { MemberAvatar } from "./member-avatar";
import { safePrayerSourceUrl } from "./prayer-source-search";

const prayerLinkSchema = z.string().max(2000).refine((value) => value === "" || safePrayerSourceUrl(value), "원문 링크를 확인해주세요.");

export const prayerEntrySchema = z.object({
  title: z.string().trim().min(1, "항목 이름을 입력해주세요.").max(120),
  detail: z.string().trim().max(500).default(""),
  sourceUrl: prayerLinkSchema.optional(),
  additionalSourceUrls: z.array(prayerLinkSchema).max(9).optional(),
  sourceModes: z.record(z.string().max(2000).refine((url) => Boolean(safePrayerSourceUrl(url))), z.enum(["image", "external"]))
    .refine((modes) => Object.keys(modes).length <= 10).optional(),
  sourceLabels: z.record(z.string().max(2000).refine((url) => Boolean(safePrayerSourceUrl(url))), z.string().trim().max(120))
    .refine((labels) => Object.keys(labels).length <= 10).optional(),
});

// Keep old entries readable so editors can replace a stale address.
export const writablePrayerEntrySchema = prayerEntrySchema.refine((entry) =>
  ![entry.sourceUrl, ...entry.additionalSourceUrls ?? []].some(url => url && isTemporaryScoreLink(url, entry.sourceModes?.[url])),
  temporaryScoreMessage);

export const prayerMeetingSchema = z.object({
  id: z.string().uuid().nullable(),
  version: z.number().int().min(0),
  eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => {
    const date = new Date(`${value}T12:00:00Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
  }, "올바른 날짜를 선택해주세요."),
  entries: z.array(writablePrayerEntrySchema).min(1, "순서를 하나 이상 추가해주세요.").max(100),
});

export type PrayerEntry = z.infer<typeof prayerEntrySchema>;

export function prayerEntryLinks(entry: PrayerEntry): string[] {
  return [...new Set([entry.sourceUrl, ...(entry.additionalSourceUrls ?? [])]
    .filter((url): url is string => Boolean(url && safePrayerSourceUrl(url))))];
}

export function serializePrayerEntry({ title, detail, sourceUrl, additionalSourceUrls, sourceLabels, sourceModes }: PrayerEntry): PrayerEntry {
  const extra = additionalSourceUrls?.filter(Boolean);
  const urls = new Set([sourceUrl, ...(extra ?? [])]);
  const modes = Object.fromEntries(Object.entries(sourceModes ?? {}).filter(([url]) => urls.has(url)));
  const labels = Object.fromEntries(Object.entries(sourceLabels ?? {}).filter(([url, label]) => urls.has(url) && label.trim()).map(([url, label]) => [url, label.trim()]));
  return { title, detail, ...(sourceUrl ? { sourceUrl } : {}), ...(extra?.length ? { additionalSourceUrls: extra } : {}),
    ...(Object.keys(labels).length ? { sourceLabels: labels } : {}), ...(Object.keys(modes).length ? { sourceModes: modes } : {}) };
}
export type PrayerMeeting = {
  id: string;
  event_date: string;
  entries: PrayerEntry[];
  leader_avatars?: Partial<Record<string, MemberAvatar["preset"]>>;
  version: number;
  created_at: string;
  updated_at: string;
};
export type PrayerSummary = Pick<PrayerMeeting, "id" | "event_date" | "created_at">;

export function seattleDate() {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date());
}

export function formatPrayerDate(value: string, locale: "ko" | "en" = "ko") {
  return new Intl.DateTimeFormat(locale === "en" ? "en-US" : "ko-KR", { timeZone: "UTC", year: "numeric", month: "long", day: "numeric", weekday: "long" })
    .format(new Date(`${value}T12:00:00Z`));
}
